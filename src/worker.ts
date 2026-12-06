import { readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { JsonValue, OrcaWorkerApi } from 'orca/worker'
import { t } from './i18n'
import { applyIdempotentPathFix, type PathFixResult } from './path-helper'
import { parseAndValidatePreset } from './preset'
import {
  isProbeVerifiedComplete,
  scanAllItems,
  verifySingleItem
} from './probe'
import {
  CATALOG_ITEM_MAP,
  CATALOG_ITEMS,
  computeSummaryCounts,
  createDefaultWizardState,
  STEP_ORDER,
  validateGitLabUrl,
  type DiagnosticReport,
  type GroupId,
  type ItemId,
  type LanguageCode,
  type ProbeItemResult,
  type SetupPresetV1,
  type SetupSnapshot,
  type StoredItemState,
  type WizardStateV1,
  type WizardStep
} from './protocol'
import { compactDiagnosticError, sanitizeDiagnosticReport } from './sanitize'
import {
  buildCurrentMachinePresetPreview,
  installOrcaPluginWithApproval,
  launchInteractiveInstall,
  pickEffectiveWorkspaceId,
  pickPresetSystemFile,
  resolveLocalWorkspaces,
  runGitLabStdinLogin,
  runGitLabTestConnection,
  scaffoldBotSoulTemplate,
  type ActionDeps
} from './worker-actions'

const STORAGE_LANG_KEY = 'setup.language.v1'
const STORAGE_STATE_KEY = 'setup.state.v1'
const STORAGE_PRESET_KEY = 'setup.preset.v1'
const STORAGE_WORKSPACE_KEY = 'setup.selectedWorkspaceId.v1'

export type WorkerDeps = ActionDeps & {
  scanAll?: (gitlabHostUrl: string) => Promise<Record<ItemId, ProbeItemResult>>
  verifyItem?: (itemId: ItemId, gitlabHostUrl: string) => Promise<ProbeItemResult>
  applyPathFix?: (targetDir: string) => Promise<PathFixResult>
  now?: () => number
}

function normalizeLanguage(raw: JsonValue | null): LanguageCode | null {
  return raw === 'vi' || raw === 'en' ? raw : null
}

function normalizeStoredItem(
  defId: ItemId,
  groupId: GroupId,
  raw: unknown
): StoredItemState {
  const r = typeof raw === 'object' && raw !== null ? (raw as Partial<StoredItemState>) : {}
  const choice = r.userChoice === 'yes' || r.userChoice === 'no' ? r.userChoice : 'unset'
  const status =
    r.status === 'completed' || r.status === 'skipped' || r.status === 'error'
      ? r.status
      : 'not_started'
  return {
    id: defId,
    groupId,
    userChoice: choice,
    status,
    preinstalled: Boolean(r.preinstalled),
    lastErrorCode: typeof r.lastErrorCode === 'string' ? r.lastErrorCode : null,
    lastErrorMessage:
      typeof r.lastErrorMessage === 'string'
        ? compactDiagnosticError(r.lastErrorMessage, 2)
        : null,
    remediationHintKey: typeof r.remediationHintKey === 'string' ? r.remediationHintKey : null,
    lastCheckedAt: typeof r.lastCheckedAt === 'number' ? r.lastCheckedAt : null
  }
}

function normalizeWizardState(raw: JsonValue | null, now: number): WizardStateV1 {
  const base = createDefaultWizardState(now)
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return base
  const r = raw as Partial<WizardStateV1>

  const step =
    typeof r.currentStep === 'string' && (STEP_ORDER as readonly string[]).includes(r.currentStep)
      ? (r.currentStep as WizardStep)
      : base.currentStep

  const items = { ...base.items }
  const rawItems =
    typeof r.items === 'object' && r.items !== null ? (r.items as Record<string, unknown>) : {}
  for (const def of CATALOG_ITEMS) {
    items[def.id] = normalizeStoredItem(def.id, def.groupId, rawItems[def.id])
  }

  const rawGroups =
    typeof r.groupDecisions === 'object' && r.groupDecisions !== null
      ? (r.groupDecisions as Record<string, unknown>)
      : {}
  const pickChoice = (val: unknown) => (val === 'yes' || val === 'no' ? val : 'unset')

  const rawGitLab =
    typeof r.gitlabConfig === 'object' && r.gitlabConfig !== null
      ? (r.gitlabConfig as Record<string, unknown>)
      : {}
  const mode = rawGitLab.mode === 'self_hosted' ? 'self_hosted' : 'gitlab.com'
  const rawHost = typeof rawGitLab.hostUrl === 'string' ? rawGitLab.hostUrl : 'https://gitlab.com'
  const urlCheck = validateGitLabUrl(rawHost)

  return {
    version: 1,
    currentStep: step,
    presetSource: r.presetSource === 'imported' ? 'imported' : 'default',
    presetName: typeof r.presetName === 'string' ? r.presetName : null,
    groupDecisions: {
      ui_plugins: pickChoice(rawGroups.ui_plugins),
      cli_tools: pickChoice(rawGroups.cli_tools),
      ai_agents: pickChoice(rawGroups.ai_agents),
      bot_voice_connectors: pickChoice(rawGroups.bot_voice_connectors)
    },
    items,
    gitlabConfig: {
      mode,
      hostUrl: mode === 'gitlab.com' ? 'https://gitlab.com' : urlCheck.valid ? urlCheck.normalizedUrl : rawHost
    },
    updatedAt: typeof r.updatedAt === 'number' ? r.updatedAt : now
  }
}

function emptyProbesMap(now: number): Record<ItemId, ProbeItemResult> {
  const map = {} as Record<ItemId, ProbeItemResult>
  for (const def of CATALOG_ITEMS) {
    map[def.id] = {
      id: def.id,
      groupId: def.groupId,
      detectedPresent: false,
      pathReady: false,
      authReady: !def.requiresAuth,
      needsShellRestart: false,
      detectedVersion: null,
      resolvedBinaryPath: null,
      installCommandHint: null,
      noteCode: null,
      checkedAt: now
    }
  }
  return map
}

function applyPreinstalledDetection(
  state: WizardStateV1,
  probes: Readonly<Record<ItemId, ProbeItemResult>>,
  now: number
): WizardStateV1 {
  const nextItems = { ...state.items }
  for (const def of CATALOG_ITEMS) {
    const probe = probes[def.id]
    const prev = nextItems[def.id]
    if (!probe) continue

    if (isProbeVerifiedComplete(probe)) {
      const shouldAutoComplete =
        prev.userChoice !== 'no' && (prev.status === 'not_started' || prev.status === 'error' || prev.status === 'completed')
      if (shouldAutoComplete) {
        nextItems[def.id] = {
          ...prev,
          status: 'completed',
          preinstalled: prev.status === 'not_started' ? true : prev.preinstalled,
          lastErrorCode: null,
          lastErrorMessage: null,
          remediationHintKey: null,
          lastCheckedAt: probe.checkedAt
        }
      }
      continue
    }

    if (probe.detectedPresent && prev.status === 'not_started') {
      nextItems[def.id] = {
        ...prev,
        preinstalled: true,
        lastCheckedAt: probe.checkedAt
      }
    }
  }

  return { ...state, items: nextItems, updatedAt: now }
}

function applyPresetSelections(state: WizardStateV1, preset: SetupPresetV1, now: number): WizardStateV1 {
  const desiredTags = new Set<string>([
    ...preset.uiPlugins,
    ...preset.cliTools,
    ...preset.aiAgents,
    ...preset.skills,
    ...preset.connectors
  ])
  if (preset.botTemplate.soulMd) desiredTags.add('gengar-soul')
  if (preset.voiceModels.length > 0) desiredTags.add('whisper-tiny+silero-vad')

  const nextItems = { ...state.items }
  for (const def of CATALOG_ITEMS) {
    const prev = nextItems[def.id]
    if (prev.status === 'completed') continue
    const wanted = desiredTags.has(def.presetTag)
    nextItems[def.id] = {
      ...prev,
      userChoice: wanted ? 'yes' : 'no',
      status: wanted ? (prev.status === 'error' ? 'error' : 'not_started') : 'skipped'
    }
  }

  return {
    ...state,
    presetSource: 'imported',
    presetName: preset.name,
    items: nextItems,
    updatedAt: now
  }
}

/**
 * Creates the Setup Assistant trusted-worker instance with injectable dependencies.
 * Formula: Hydrate persisted state -> bind request handlers -> broadcast snapshot & status bar.
 * Warning: Never stores authentication tokens in closure variables or orca.storage.
 */
export function createWorker(deps: WorkerDeps = {}): (orca: OrcaWorkerApi) => Promise<void> {
  const platform = deps.platform ?? process.platform
  const getNow = deps.now ?? Date.now

  return async function activate(orca: OrcaWorkerApi): Promise<void> {
    let probesCache: Record<ItemId, ProbeItemResult> | null = null
    let lastScanAt: number | null = null
    let lastNotice: string | null = null

    async function loadLanguage(): Promise<LanguageCode | null> {
      return normalizeLanguage(await orca.storage.get(STORAGE_LANG_KEY))
    }

    async function loadState(language: LanguageCode | null): Promise<WizardStateV1> {
      const state = normalizeWizardState(await orca.storage.get(STORAGE_STATE_KEY), getNow())
      if (language === null && state.currentStep !== 'language') {
        return { ...state, currentStep: 'language' }
      }
      return state
    }

    async function loadPreset(): Promise<SetupPresetV1 | null> {
      const raw = await orca.storage.get(STORAGE_PRESET_KEY)
      if (typeof raw !== 'object' || raw === null) return null
      const parsed = parseAndValidatePreset(JSON.stringify(raw), 'en')
      return parsed.valid ? parsed.preset : null
    }

    async function saveState(state: WizardStateV1): Promise<void> {
      await orca.storage.set(STORAGE_STATE_KEY, state as unknown as JsonValue)
    }

    async function updateStatusBar(
      state: WizardStateV1,
      lang: LanguageCode | null
    ): Promise<void> {
      const counts = computeSummaryCounts(state.items)
      const text =
        counts.error > 0
          ? lang === 'vi'
            ? `Setup: ${counts.error} lỗi`
            : `Setup: ${counts.error} errors`
          : lang === 'vi'
            ? `Setup: ${counts.completed}/${counts.total} xong`
            : `Setup: ${counts.completed}/${counts.total} done`
      const tone = counts.error > 0 ? 'warning' : counts.completed === counts.total ? 'success' : 'neutral'
      try {
        await orca.host.call('statusBar.update', {
          id: 'setup-status',
          text,
          tone
        })
      } catch {
        // Ignore when running under minimal host test doubles without status bar support.
      }
    }

    async function buildSnapshot(
      language: LanguageCode | null,
      state: WizardStateV1,
      preset: SetupPresetV1 | null
    ): Promise<SetupSnapshot> {
      const rawSelectedWs = await orca.storage.get(STORAGE_WORKSPACE_KEY)
      const selectedWorkspaceId = typeof rawSelectedWs === 'string' ? rawSelectedWs : null
      const { focusedWorkspaceId, workspaces } = await resolveLocalWorkspaces(orca)
      const effectiveWorkspaceId = pickEffectiveWorkspaceId(
        workspaces,
        focusedWorkspaceId,
        selectedWorkspaceId
      )

      return {
        language,
        state,
        probes: probesCache ?? emptyProbesMap(getNow()),
        preset,
        platform,
        workspaces,
        selectedWorkspaceId,
        effectiveWorkspaceId,
        summaryCounts: computeSummaryCounts(state.items),
        lastScanAt,
        lastNotice
      }
    }

    async function emitSnapshot(snapshot: SetupSnapshot): Promise<SetupSnapshot> {
      await updateStatusBar(snapshot.state, snapshot.language)
      orca.panels.post('setup.snapshot', snapshot)
      return snapshot
    }

    async function runFullScan(
      language: LanguageCode | null,
      state: WizardStateV1
    ): Promise<{ state: WizardStateV1; probes: Record<ItemId, ProbeItemResult> }> {
      const runner = deps.scanAll ?? ((host) => scanAllItems(host, deps.probeDeps))
      const probes = await runner(state.gitlabConfig.hostUrl)
      probesCache = probes
      lastScanAt = getNow()
      const nextState = applyPreinstalledDetection(state, probes, lastScanAt)
      await saveState(nextState)
      return { state: nextState, probes }
    }

    async function verifyOneAndPersist(
      itemId: ItemId,
      language: LanguageCode | null,
      state: WizardStateV1
    ): Promise<{ state: WizardStateV1; probe: ProbeItemResult }> {
      const runner =
        deps.verifyItem ?? ((id, host) => verifySingleItem(id, host, deps.probeDeps))
      const probe = await runner(itemId, state.gitlabConfig.hostUrl)
      probesCache = { ...(probesCache ?? emptyProbesMap(getNow())), [itemId]: probe }

      const activeLang = language ?? 'en'
      const prev = state.items[itemId]
      const verified = isProbeVerifiedComplete(probe)

      let nextItem: StoredItemState
      if (verified) {
        nextItem = {
          ...prev,
          userChoice: prev.userChoice === 'no' ? 'yes' : prev.userChoice,
          status: 'completed',
          lastErrorCode: null,
          lastErrorMessage: null,
          remediationHintKey: probe.needsShellRestart ? 'hint.open_new_terminal' : null,
          lastCheckedAt: probe.checkedAt
        }
      } else {
        const errorCode =
          probe.detectedPresent && !probe.pathReady
            ? 'path_missing'
            : probe.detectedPresent && !probe.authReady
              ? 'auth_missing'
              : 'verify_incomplete'
        const hintKey =
          probe.noteCode ??
          (probe.needsShellRestart
            ? 'hint.open_new_terminal'
            : CATALOG_ITEM_MAP[itemId].kind === 'orca_connector'
              ? 'hint.orca_settings_connector'
              : 'hint.run_admin_or_terminal')
        nextItem = {
          ...prev,
          status: 'error',
          lastErrorCode: errorCode,
          lastErrorMessage: t(activeLang, 'err.verify_incomplete'),
          remediationHintKey: hintKey,
          lastCheckedAt: probe.checkedAt
        }
      }

      const nextState: WizardStateV1 = {
        ...state,
        items: { ...state.items, [itemId]: nextItem },
        updatedAt: getNow()
      }
      await saveState(nextState)
      return { state: nextState, probe }
    }

    orca.panels.handle('setup.getSnapshot', async () => {
      const language = await loadLanguage()
      let state = await loadState(language)
      const preset = await loadPreset()
      if (!probesCache) {
        const scanned = await runFullScan(language, state)
        state = scanned.state
      }
      const snap = await buildSnapshot(language, state, preset)
      await updateStatusBar(state, language)
      return snap
    })

    orca.panels.handle('setup.setLanguage', async ({ language }) => {
      const validLang: LanguageCode = language === 'vi' ? 'vi' : 'en'
      await orca.storage.set(STORAGE_LANG_KEY, validLang)
      const current = await loadState(validLang)
      const nextStep: WizardStep = current.currentStep === 'language' ? 'source' : current.currentStep
      const nextState: WizardStateV1 = { ...current, currentStep: nextStep, updatedAt: getNow() }
      await saveState(nextState)
      const preset = await loadPreset()
      return emitSnapshot(await buildSnapshot(validLang, nextState, preset))
    })

    orca.panels.handle('setup.setStep', async ({ step }) => {
      const language = await loadLanguage()
      const state = await loadState(language)
      // BR-01: Never advance past language step while display language is unset.
      const nextStep: WizardStep = language === null ? 'language' : step
      const nextState: WizardStateV1 = { ...state, currentStep: nextStep, updatedAt: getNow() }
      await saveState(nextState)
      const preset = await loadPreset()
      return emitSnapshot(await buildSnapshot(language, nextState, preset))
    })

    orca.panels.handle('setup.selectPresetSource', async ({ source }) => {
      const language = await loadLanguage()
      const state = await loadState(language)
      const nextState: WizardStateV1 = {
        ...state,
        presetSource: source === 'imported' ? 'imported' : 'default',
        updatedAt: getNow()
      }
      await saveState(nextState)
      const preset = await loadPreset()
      return emitSnapshot(await buildSnapshot(language, nextState, preset))
    })

    orca.panels.handle('setup.pickAndParsePreset', async () => {
      const language = (await loadLanguage()) ?? 'en'
      const pick = deps.pickFile ?? (() => pickPresetSystemFile(platform))
      const readText = deps.readFileText ?? ((p: string) => readFileSync(p, 'utf8'))
      const filePath = await pick()
      if (!filePath) {
        return { cancelled: true, path: null, rawJson: null, result: null }
      }
      try {
        const rawJson = readText(filePath)
        const result = parseAndValidatePreset(rawJson, language)
        return { cancelled: false, path: filePath, rawJson, result }
      } catch (err) {
        const detail = compactDiagnosticError(err instanceof Error ? err.message : String(err), 1) ?? 'read error'
        return {
          cancelled: false,
          path: filePath,
          rawJson: null,
          result: {
            valid: false,
            error: t(language, 'err.preset.invalidJson', { detail }),
            preset: null
          }
        }
      }
    })

    orca.panels.handle('setup.parsePresetJson', async ({ rawJson }) => {
      const language = (await loadLanguage()) ?? 'en'
      return parseAndValidatePreset(rawJson, language)
    })

    orca.panels.handle('setup.applyImportedPreset', async ({ rawJson }) => {
      const language = await loadLanguage()
      const activeLang = language ?? 'en'
      const parsed = parseAndValidatePreset(rawJson, activeLang)
      if (!parsed.valid || !parsed.preset) {
        throw Object.assign(new Error(parsed.error ?? 'Invalid preset'), { code: 'invalid_params' })
      }
      await orca.storage.set(STORAGE_PRESET_KEY, parsed.preset as unknown as JsonValue)
      const state = await loadState(language)
      const nextState = applyPresetSelections(state, parsed.preset, getNow())
      await saveState(nextState)
      lastNotice = t(activeLang, 'importAppliedSuccess', { name: parsed.preset.name })
      return emitSnapshot(await buildSnapshot(language, nextState, parsed.preset))
    })

    orca.panels.handle('setup.getExportPresetPreview', async () => {
      const language = (await loadLanguage()) ?? 'en'
      const state = await loadState(language)
      if (!probesCache) {
        await runFullScan(language, state)
      }
      return buildCurrentMachinePresetPreview(
        probesCache ?? emptyProbesMap(getNow()),
        language,
        deps
      )
    })

    orca.panels.handle('setup.scanAll', async () => {
      const language = await loadLanguage()
      const state = await loadState(language)
      const scanned = await runFullScan(language, state)
      const preset = await loadPreset()
      return emitSnapshot(await buildSnapshot(language, scanned.state, preset))
    })

    orca.panels.handle('setup.setGroupDecision', async ({ groupId, choice }) => {
      const language = await loadLanguage()
      const state = await loadState(language)
      const nextItems = { ...state.items }

      for (const def of CATALOG_ITEMS) {
        if (def.groupId !== groupId) continue
        const prev = nextItems[def.id]
        if (choice === 'no') {
          if (prev.status === 'completed') continue
          nextItems[def.id] = { ...prev, userChoice: 'no', status: 'skipped' }
          continue
        }
        if (prev.status === 'skipped') {
          nextItems[def.id] = { ...prev, userChoice: 'yes', status: 'not_started' }
        }
      }

      const nextState: WizardStateV1 = {
        ...state,
        groupDecisions: { ...state.groupDecisions, [groupId]: choice },
        items: nextItems,
        updatedAt: getNow()
      }
      await saveState(nextState)
      const preset = await loadPreset()
      return emitSnapshot(await buildSnapshot(language, nextState, preset))
    })

    orca.panels.handle('setup.setItemDecision', async ({ itemId, choice }) => {
      const language = await loadLanguage()
      const state = await loadState(language)
      const prev = state.items[itemId]
      const nextStatus =
        choice === 'no'
          ? 'skipped'
          : prev.status === 'skipped'
            ? 'not_started'
            : prev.status

      const nextState: WizardStateV1 = {
        ...state,
        items: {
          ...state.items,
          [itemId]: { ...prev, userChoice: choice, status: nextStatus }
        },
        updatedAt: getNow()
      }
      await saveState(nextState)
      const preset = await loadPreset()
      return emitSnapshot(await buildSnapshot(language, nextState, preset))
    })

    orca.panels.handle('setup.installItem', async ({ itemId, mode }) => {
      const language = await loadLanguage()
      const activeLang = language ?? 'en'
      const state = await loadState(language)
      const rawSelectedWs = await orca.storage.get(STORAGE_WORKSPACE_KEY)
      const selectedWs = typeof rawSelectedWs === 'string' ? rawSelectedWs : null

      const launchRes = await launchInteractiveInstall(
        orca,
        itemId,
        mode ?? 'package',
        state.gitlabConfig.hostUrl,
        selectedWs,
        activeLang,
        platform,
        deps
      )
      lastNotice = launchRes.message
      const preset = await loadPreset()
      const snapshot = await emitSnapshot(await buildSnapshot(language, state, preset))
      return { snapshot, ...launchRes }
    })

    orca.panels.handle('setup.installOrcaPlugin', async ({ itemId, approveFingerprint }) => {
      const language = await loadLanguage()
      const activeLang = language ?? 'en'
      let state = await loadState(language)
      const res = await installOrcaPluginWithApproval(itemId, approveFingerprint, activeLang, deps)

      if (res.ok && res.probe) {
        if (!probesCache) {
          probesCache = emptyProbesMap(getNow())
        }
        probesCache[itemId] = res.probe
        if (isProbeVerifiedComplete(res.probe)) {
          state = {
            ...state,
            items: {
              ...state.items,
              [itemId]: {
                ...state.items[itemId],
                userChoice: 'yes',
                status: 'completed',
                lastErrorCode: null,
                lastErrorMessage: null,
                remediationHintKey: null,
                verifiedAt: getNow()
              }
            },
            updatedAt: getNow()
          }
          await saveState(state)
        }
      } else if (res.status === 'error') {
        state = {
          ...state,
          items: {
            ...state.items,
            [itemId]: {
              ...state.items[itemId],
              status: 'error',
              lastErrorCode: 'plugin_install_failed',
              lastErrorMessage: res.message,
              remediationHintKey: 'hint.run_admin_or_terminal'
            }
          },
          updatedAt: getNow()
        }
        await saveState(state)
      }

      lastNotice = res.message
      const preset = await loadPreset()
      const snapshot = await emitSnapshot(await buildSnapshot(language, state, preset))
      return {
        ok: res.ok,
        status: res.status,
        snapshot,
        message: res.message,
        ...(res.approval ? { approval: res.approval } : {})
      }
    })

    orca.panels.handle('setup.applyPathFix', async ({ itemId }) => {
      const language = await loadLanguage()
      const state = await loadState(language)
      const probe = probesCache?.[itemId]
      const targetDir = probe?.resolvedBinaryPath ? dirname(probe.resolvedBinaryPath) : ''
      const fixRunner = deps.applyPathFix ?? ((dir) => applyIdempotentPathFix(dir, deps.probeDeps))
      const fixRes = await fixRunner(targetDir)

      const verified = await verifyOneAndPersist(itemId, language, state)
      lastNotice = fixRes.detail
      const preset = await loadPreset()
      const snapshot = await emitSnapshot(await buildSnapshot(language, verified.state, preset))
      return {
        snapshot,
        updated: fixRes.updated,
        detail: fixRes.detail,
        needsShellRestart: fixRes.needsShellRestart || verified.probe.needsShellRestart
      }
    })

    orca.panels.handle('setup.verifyItem', async ({ itemId }) => {
      const language = await loadLanguage()
      const state = await loadState(language)
      const verified = await verifyOneAndPersist(itemId, language, state)
      const preset = await loadPreset()
      return emitSnapshot(await buildSnapshot(language, verified.state, preset))
    })

    orca.panels.handle('setup.updateGitLabConfig', async ({ mode, hostUrl }) => {
      const language = await loadLanguage()
      const state = await loadState(language)
      const nextMode = mode === 'self_hosted' ? 'self_hosted' : 'gitlab.com'
      const nextHost =
        nextMode === 'gitlab.com'
          ? 'https://gitlab.com'
          : (hostUrl ?? state.gitlabConfig.hostUrl).trim()
      const nextState: WizardStateV1 = {
        ...state,
        gitlabConfig: { mode: nextMode, hostUrl: nextHost },
        updatedAt: getNow()
      }
      await saveState(nextState)
      const preset = await loadPreset()
      return emitSnapshot(await buildSnapshot(language, nextState, preset))
    })

    orca.panels.handle('setup.testGitLabConnection', async ({ hostUrl, token }) => {
      const language = (await loadLanguage()) ?? 'en'
      return runGitLabTestConnection(hostUrl, token, language, deps)
    })

    orca.panels.handle('setup.loginGitLabWithToken', async ({ hostUrl, token }) => {
      const language = await loadLanguage()
      const activeLang = language ?? 'en'
      const state = await loadState(language)
      const loginRes = await runGitLabStdinLogin(hostUrl, token, activeLang, deps)

      if (loginRes.probe) {
        probesCache = { ...(probesCache ?? emptyProbesMap(getNow())), 'tool.glab': loginRes.probe }
      }

      const prevGlab = state.items['tool.glab']
      const nextGlab: StoredItemState = loginRes.ok
        ? {
            ...prevGlab,
            userChoice: 'yes',
            status: 'completed',
            lastErrorCode: null,
            lastErrorMessage: null,
            remediationHintKey: loginRes.hintKey,
            lastCheckedAt: getNow()
          }
        : {
            ...prevGlab,
            userChoice: 'yes',
            status: 'error',
            lastErrorCode: loginRes.errorCode,
            lastErrorMessage: compactDiagnosticError(loginRes.message, 2),
            remediationHintKey: loginRes.hintKey,
            lastCheckedAt: getNow()
          }

      const urlCheck = validateGitLabUrl(hostUrl)
      const nextState: WizardStateV1 = {
        ...state,
        gitlabConfig: {
          mode: urlCheck.hostname === 'gitlab.com' ? 'gitlab.com' : 'self_hosted',
          hostUrl: urlCheck.valid ? urlCheck.normalizedUrl : state.gitlabConfig.hostUrl
        },
        items: { ...state.items, 'tool.glab': nextGlab },
        updatedAt: getNow()
      }
      await saveState(nextState)
      lastNotice = loginRes.message
      const preset = await loadPreset()
      const snapshot = await emitSnapshot(await buildSnapshot(language, nextState, preset))
      return {
        ok: loginRes.ok,
        snapshot,
        message: loginRes.message,
        hintKey: loginRes.hintKey
      }
    })

    orca.panels.handle('setup.scaffoldBotSoul', async () => {
      const language = await loadLanguage()
      const state = await loadState(language)
      const preset = await loadPreset()
      const res = scaffoldBotSoulTemplate(preset, deps)
      const verified = await verifyOneAndPersist('bot.gengar-soul', language, state)
      lastNotice = res.path
      const snapshot = await emitSnapshot(await buildSnapshot(language, verified.state, preset))
      return { snapshot, ...res }
    })

    orca.panels.handle(
      'setup.markErrorAndSkip',
      async ({ itemId, errorCode, errorMessage, remediationHintKey }) => {
        const language = await loadLanguage()
        const state = await loadState(language)
        const prev = state.items[itemId]
        const nextState: WizardStateV1 = {
          ...state,
          items: {
            ...state.items,
            [itemId]: {
              ...prev,
              status: 'error',
              lastErrorCode: errorCode || 'manual_skip',
              lastErrorMessage: compactDiagnosticError(errorMessage, 2),
              remediationHintKey: remediationHintKey ?? null,
              lastCheckedAt: getNow()
            }
          },
          updatedAt: getNow()
        }
        await saveState(nextState)
        const preset = await loadPreset()
        return emitSnapshot(await buildSnapshot(language, nextState, preset))
      }
    )

    orca.panels.handle('setup.buildDiagnosticReport', async (): Promise<DiagnosticReport> => {
      const language = await loadLanguage()
      const activeLang = language ?? 'en'
      const state = await loadState(language)
      const preset = await loadPreset()
      const snapshot = await buildSnapshot(language, state, preset)
      return sanitizeDiagnosticReport(snapshot, activeLang, new Date(getNow()).toISOString())
    })

    orca.panels.handle('setup.selectWorkspace', async ({ workspaceId }) => {
      await orca.storage.set(STORAGE_WORKSPACE_KEY, workspaceId)
      const language = await loadLanguage()
      const state = await loadState(language)
      const preset = await loadPreset()
      return emitSnapshot(await buildSnapshot(language, state, preset))
    })

    orca.panels.handle('setup.resetProgress', async () => {
      const language = await loadLanguage()
      const fresh = createDefaultWizardState(getNow())
      const nextState: WizardStateV1 = {
        ...fresh,
        currentStep: language ? 'source' : 'language'
      }
      await orca.storage.delete(STORAGE_PRESET_KEY)
      await saveState(nextState)
      probesCache = null
      const scanned = await runFullScan(language, nextState)
      lastNotice = null
      return emitSnapshot(await buildSnapshot(language, scanned.state, null))
    })

    orca.commands.register('scan-all', async () => {
      const language = await loadLanguage()
      const state = await loadState(language)
      const scanned = await runFullScan(language, state)
      const preset = await loadPreset()
      await emitSnapshot(await buildSnapshot(language, scanned.state, preset))
      return `Scanned ${CATALOG_ITEMS.length} setup items.`
    })
  }
}

export default createWorker()

import { atom, files, plugin, read, set } from 'orca'
import { t } from './i18n'
import {
  STEP_ORDER,
  type CatalogItemDef,
  type DiagnosticReport,
  type GitLabTestResult,
  type GroupId,
  type ItemId,
  type LanguageCode,
  type PluginApprovalPrompt,
  type PresetExportPreview,
  type PresetParseResult,
  type SetupSnapshot,
  type WizardStep
} from './protocol'

export type BannerNotice = {
  tone: 'neutral' | 'success' | 'accent' | 'warning' | 'danger'
  text: string
}

export const snapshotAtom = atom<SetupSnapshot | null>(null)
export const busyAtom = atom<boolean>(false)
export const bannerNoticeAtom = atom<BannerNotice | null>(null)
export const pendingLangAtom = atom<LanguageCode | null>(null)
export const ephemeralGitLabTokenAtom = atom<string>('')
export const gitlabUrlDraftAtom = atom<string>('https://gitlab.com')
export const importJsonAtom = atom<string>('')
export const importParseResultAtom = atom<PresetParseResult | null>(null)
export const exportPreviewAtom = atom<PresetExportPreview | null>(null)
export const gitlabTestResultAtom = atom<GitLabTestResult | null>(null)
export const diagnosticReportAtom = atom<DiagnosticReport | null>(null)
export const pluginApprovalAtom = atom<PluginApprovalPrompt | null>(null)

function errText(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

export function setBanner(
  tone: BannerNotice['tone'],
  text: string
): void {
  set(bannerNoticeAtom, { tone, text })
}

/**
 * Applies a fresh SetupSnapshot to UI atoms and clears ephemeral secrets on step switch.
 * Formula: Sync snapshotAtom, pendingLangAtom, gitlabUrlDraftAtom; wipe token if leaving group_cli.
 * Warning: Never persist ephemeralGitLabTokenAtom to storage.
 */
export function applySnapshotToAtoms(snap: SetupSnapshot): void {
  const prevStep = read(snapshotAtom)?.state.currentStep
  set(snapshotAtom, snap)
  if (snap.language) {
    set(pendingLangAtom, snap.language)
  }
  if (prevStep !== snap.state.currentStep && prevStep === 'group_cli') {
    set(ephemeralGitLabTokenAtom, '')
    set(gitlabTestResultAtom, null)
  }
  set(gitlabUrlDraftAtom, snap.state.gitlabConfig.hostUrl)
}

export async function runBusyAction<T>(fn: () => Promise<T>): Promise<T | null> {
  set(busyAtom, true)
  try {
    return await fn()
  } catch (err) {
    setBanner('danger', errText(err))
    return null
  } finally {
    set(busyAtom, false)
  }
}

export async function loadInitialSnapshot(): Promise<void> {
  await runBusyAction(async () => {
    const snap = await plugin.request('setup.getSnapshot')
    applySnapshotToAtoms(snap)
  })
}

export async function confirmLanguageSelection(lang: LanguageCode): Promise<void> {
  await runBusyAction(async () => {
    const snap = await plugin.request('setup.setLanguage', { language: lang })
    applySnapshotToAtoms(snap)
    set(bannerNoticeAtom, null)
  })
}

export async function navigateToStep(step: WizardStep): Promise<void> {
  const current = read(snapshotAtom)
  if (!current?.language && step !== 'language') return
  set(ephemeralGitLabTokenAtom, '')
  set(pluginApprovalAtom, null)
  await runBusyAction(async () => {
    const snap = await plugin.request('setup.setStep', { step })
    applySnapshotToAtoms(snap)
    if (step === 'summary') {
      const report = await plugin.request('setup.buildDiagnosticReport')
      set(diagnosticReportAtom, report)
    }
  })
}

export function getAdjacentStep(current: WizardStep, offset: -1 | 1): WizardStep | null {
  const idx = STEP_ORDER.indexOf(current)
  if (idx === -1) return null
  const next = STEP_ORDER[idx + offset]
  return next ?? null
}

export async function scanAllAction(): Promise<void> {
  await runBusyAction(async () => {
    const snap = await plugin.request('setup.scanAll')
    applySnapshotToAtoms(snap)
  })
}

export async function setGroupDecisionAction(groupId: GroupId, choice: 'yes' | 'no'): Promise<void> {
  await runBusyAction(async () => {
    const snap = await plugin.request('setup.setGroupDecision', { groupId, choice })
    applySnapshotToAtoms(snap)
  })
}

export async function setItemDecisionAction(itemId: ItemId, choice: 'yes' | 'no'): Promise<void> {
  if (choice === 'no') {
    const currentApproval = read(pluginApprovalAtom)
    if (currentApproval?.itemId === itemId) {
      set(pluginApprovalAtom, null)
    }
  }
  await runBusyAction(async () => {
    const snap = await plugin.request('setup.setItemDecision', { itemId, choice })
    applySnapshotToAtoms(snap)
  })
}

export async function chooseYesAndInstallItemAction(def: CatalogItemDef): Promise<void> {
  await runBusyAction(async () => {
    const snap = await plugin.request('setup.setItemDecision', { itemId: def.id, choice: 'yes' })
    applySnapshotToAtoms(snap)

    const item = snap.state.items[def.id]
    const probe = snap.probes[def.id]
    if (item?.status === 'completed') return

    if (def.kind === 'orca_plugin') {
      const res = await plugin.request(
        'setup.installOrcaPlugin',
        { itemId: def.id },
        { timeoutMs: 90_000 }
      )
      applySnapshotToAtoms(res.snapshot)
      if (res.status === 'approval_required' && res.approval) {
        set(pluginApprovalAtom, res.approval)
        setBanner('warning', res.message)
        return
      }
      set(pluginApprovalAtom, null)
      setBanner(res.ok ? 'success' : 'danger', res.message)
      return
    }

    if (def.id === 'bot.gengar-soul') {
      const res = await plugin.request('setup.scaffoldBotSoul')
      applySnapshotToAtoms(res.snapshot)
      setBanner('success', `${res.reason === 'created' ? 'Created' : 'Verified'}: ${res.path}`)
      return
    }

    if (def.kind === 'voice_model' || def.kind === 'orca_connector') {
      const verified = await plugin.request('setup.verifyItem', { itemId: def.id })
      applySnapshotToAtoms(verified)
      const lang = verified.language ?? 'en'
      if (verified.state.items[def.id]?.status === 'completed') {
        setBanner('success', `${t(lang, `item.${def.id}.title`)}: ${t(lang, 'status.completed')}`)
      } else if (verified.state.items[def.id]?.lastErrorMessage) {
        setBanner('warning', verified.state.items[def.id].lastErrorMessage!)
      }
      return
    }

    if (!probe?.detectedPresent) {
      const res = await plugin.request('setup.installItem', { itemId: def.id, mode: 'package' })
      applySnapshotToAtoms(res.snapshot)
      setBanner(res.launched ? 'accent' : 'warning', res.message)
      return
    }

    if (!probe.pathReady) {
      const res = await plugin.request('setup.applyPathFix', { itemId: def.id })
      applySnapshotToAtoms(res.snapshot)
      setBanner(res.updated ? 'success' : 'accent', res.detail)
      return
    }

    if (def.id === 'tool.gh' && !probe.authReady) {
      const res = await plugin.request('setup.installItem', { itemId: 'tool.gh', mode: 'oauth' })
      applySnapshotToAtoms(res.snapshot)
      setBanner(res.launched ? 'accent' : 'warning', res.message)
    }
  })
}

export async function installItemAction(
  itemId: ItemId,
  mode: 'package' | 'oauth' = 'package'
): Promise<void> {
  await runBusyAction(async () => {
    const res = await plugin.request('setup.installItem', { itemId, mode })
    applySnapshotToAtoms(res.snapshot)
    setBanner(res.launched ? 'accent' : 'warning', res.message)
  })
}

export async function installOrcaPluginAction(
  itemId: ItemId,
  approveFingerprint?: string
): Promise<void> {
  await runBusyAction(async () => {
    const res = await plugin.request(
      'setup.installOrcaPlugin',
      { itemId, approveFingerprint },
      { timeoutMs: 90_000 }
    )
    applySnapshotToAtoms(res.snapshot)
    if (res.status === 'approval_required' && res.approval) {
      set(pluginApprovalAtom, res.approval)
      setBanner('warning', res.message)
      return
    }
    set(pluginApprovalAtom, null)
    setBanner(res.ok ? 'success' : 'danger', res.message)
  })
}

export async function applyPathFixAction(itemId: ItemId): Promise<void> {
  await runBusyAction(async () => {
    const res = await plugin.request('setup.applyPathFix', { itemId })
    applySnapshotToAtoms(res.snapshot)
    setBanner(res.updated ? 'success' : 'accent', res.detail)
  })
}

export async function verifyItemAction(itemId: ItemId): Promise<void> {
  await runBusyAction(async () => {
    const snap = await plugin.request('setup.verifyItem', { itemId })
    applySnapshotToAtoms(snap)
    const item = snap.state.items[itemId]
    const lang = snap.language ?? 'en'
    if (item?.status === 'completed') {
      setBanner('success', `${t(lang, `item.${itemId}.title`)}: ${t(lang, 'status.completed')}`)
    } else if (item?.lastErrorMessage) {
      setBanner('warning', item.lastErrorMessage)
    }
  })
}

export async function markErrorAndSkipAction(itemId: ItemId): Promise<void> {
  const snap = read(snapshotAtom)
  const lang = snap?.language ?? 'en'
  const currentMsg = snap?.state.items[itemId]?.lastErrorMessage ?? t(lang, 'err.verify_incomplete')
  const currentHint = snap?.state.items[itemId]?.remediationHintKey ?? null
  await runBusyAction(async () => {
    const updated = await plugin.request('setup.markErrorAndSkip', {
      itemId,
      errorCode: snap?.state.items[itemId]?.lastErrorCode ?? 'skipped_with_error',
      errorMessage: currentMsg,
      remediationHintKey: currentHint
    })
    applySnapshotToAtoms(updated)
  })
}

export async function scaffoldBotSoulAction(): Promise<void> {
  await runBusyAction(async () => {
    const res = await plugin.request('setup.scaffoldBotSoul')
    applySnapshotToAtoms(res.snapshot)
    setBanner('success', `${res.reason === 'created' ? 'Created' : 'Verified'}: ${res.path}`)
  })
}

export async function updateGitLabModeAction(
  mode: 'gitlab.com' | 'self_hosted',
  hostUrl?: string
): Promise<void> {
  await runBusyAction(async () => {
    const snap = await plugin.request('setup.updateGitLabConfig', { mode, hostUrl })
    applySnapshotToAtoms(snap)
  })
}

export async function testGitLabConnectionAction(): Promise<void> {
  const snap = read(snapshotAtom)
  if (!snap) return
  const hostUrl =
    snap.state.gitlabConfig.mode === 'gitlab.com' ? 'https://gitlab.com' : read(gitlabUrlDraftAtom)
  const token = read(ephemeralGitLabTokenAtom)

  await runBusyAction(async () => {
    if (snap.state.gitlabConfig.mode === 'self_hosted') {
      const updated = await plugin.request('setup.updateGitLabConfig', {
        mode: 'self_hosted',
        hostUrl
      })
      applySnapshotToAtoms(updated)
    }
    const res = await plugin.request('setup.testGitLabConnection', { hostUrl, token })
    set(gitlabTestResultAtom, res)
    const lang = snap.language ?? 'en'
    if (res.ok) {
      setBanner('success', t(lang, 'gitlabTestOk', { host: res.hostUrl, user: res.username ?? '' }))
    } else if (res.errorMessage) {
      setBanner('danger', res.errorMessage)
    }
  })
}

export async function loginGitLabWithTokenAction(): Promise<void> {
  const snap = read(snapshotAtom)
  if (!snap) return
  const hostUrl =
    snap.state.gitlabConfig.mode === 'gitlab.com' ? 'https://gitlab.com' : read(gitlabUrlDraftAtom)
  const token = read(ephemeralGitLabTokenAtom)

  await runBusyAction(async () => {
    const res = await plugin.request('setup.loginGitLabWithToken', { hostUrl, token })
    set(ephemeralGitLabTokenAtom, '')
    applySnapshotToAtoms(res.snapshot)
    setBanner(res.ok ? 'success' : 'danger', res.message)
  })
}

export async function selectPresetSourceAction(source: 'default' | 'imported'): Promise<void> {
  await runBusyAction(async () => {
    const snap = await plugin.request('setup.selectPresetSource', { source })
    applySnapshotToAtoms(snap)
  })
}

export async function pickPresetFileAction(): Promise<void> {
  await runBusyAction(async () => {
    const res = await plugin.request('setup.pickAndParsePreset')
    if (res.cancelled) return
    if (res.rawJson) set(importJsonAtom, res.rawJson)
    if (res.result) set(importParseResultAtom, res.result)
  })
}

export async function parsePresetTextAction(rawJson: string): Promise<void> {
  set(importJsonAtom, rawJson)
  if (!rawJson.trim()) {
    set(importParseResultAtom, null)
    return
  }
  const result = await plugin.request('setup.parsePresetJson', { rawJson })
  set(importParseResultAtom, result)
}

export async function applyImportedPresetAction(): Promise<void> {
  const rawJson = read(importJsonAtom)
  await runBusyAction(async () => {
    const snap = await plugin.request('setup.applyImportedPreset', { rawJson })
    applySnapshotToAtoms(snap)
    if (snap.lastNotice) setBanner('success', snap.lastNotice)
  })
}

export async function loadExportPreviewAction(): Promise<void> {
  await runBusyAction(async () => {
    const preview = await plugin.request('setup.getExportPresetPreview')
    set(exportPreviewAtom, preview)
  })
}

/**
 * Exports clean preset JSON via files.saveAs directly within a button user gesture.
 * Formula: Use preloaded exportPreviewAtom if ready or request preview, then files.saveAs.
 * Warning: Must remain directly invoked by onPress to preserve user-gesture capability.
 */
export async function savePresetExportAction(lang: LanguageCode): Promise<void> {
  try {
    const preview = read(exportPreviewAtom) ?? (await plugin.request('setup.getExportPresetPreview'))
    set(exportPreviewAtom, preview)
    const res = await files.saveAs({
      suggestedName: 'orca-setup-preset.json',
      mimeType: 'application/json',
      data: preview.jsonText
    })
    setBanner(res.status === 'saved' ? 'success' : 'neutral', t(lang, res.status === 'saved' ? 'exportSavedMsg' : 'exportCancelledMsg'))
  } catch (err) {
    setBanner('danger', errText(err))
  }
}

export async function refreshDiagnosticReportAction(): Promise<void> {
  await runBusyAction(async () => {
    const report = await plugin.request('setup.buildDiagnosticReport')
    set(diagnosticReportAtom, report)
  })
}

/**
 * Exports secret-scrubbed diagnostic report via files.saveAs within a button user gesture.
 * Formula: Use diagnosticReportAtom or buildDiagnosticReport, then invoke files.saveAs.
 * Warning: Must remain directly invoked by onPress so Orca permits the save dialog.
 */
export async function saveDiagnosticReportAction(lang: LanguageCode): Promise<void> {
  try {
    const report = read(diagnosticReportAtom) ?? (await plugin.request('setup.buildDiagnosticReport'))
    set(diagnosticReportAtom, report)
    const res = await files.saveAs({
      suggestedName: 'setup-diagnostic-report.md',
      mimeType: 'text/markdown',
      data: report.markdownText
    })
    setBanner(res.status === 'saved' ? 'success' : 'neutral', t(lang, res.status === 'saved' ? 'diagSavedMsg' : 'diagCancelledMsg'))
  } catch (err) {
    setBanner('danger', errText(err))
  }
}

export async function selectWorkspaceAction(workspaceId: string | null): Promise<void> {
  await runBusyAction(async () => {
    const snap = await plugin.request('setup.selectWorkspace', { workspaceId })
    applySnapshotToAtoms(snap)
  })
}

export async function resetProgressAction(): Promise<void> {
  set(ephemeralGitLabTokenAtom, '')
  set(gitlabTestResultAtom, null)
  set(importParseResultAtom, null)
  set(diagnosticReportAtom, null)
  await runBusyAction(async () => {
    const snap = await plugin.request('setup.resetProgress')
    applySnapshotToAtoms(snap)
    set(bannerNoticeAtom, null)
  })
}

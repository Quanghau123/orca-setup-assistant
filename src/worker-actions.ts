import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import { itemTitle, t } from './i18n'
import { buildCombinedProbeEnv, defaultExecFileAsync, type ExecResult } from './path-helper'
import {
  buildPresetExportPreview,
  DEFAULT_BOT_SOUL_TEMPLATE,
  sanitizeSoulMd
} from './preset'
import {
  buildOrcaCliEnv,
  getInstallSpec,
  isProbeVerifiedComplete,
  resolveOrcaCli,
  runResolvedCommand,
  verifySingleItem,
  type ProbeDeps
} from './probe'
import {
  CATALOG_ITEM_MAP,
  CATALOG_ITEMS,
  extractHostname,
  validateGitLabUrl,
  type GitLabTestResult,
  type ItemId,
  type LanguageCode,
  type PluginApprovalPrompt,
  type PresetExportPreview,
  type ProbeItemResult,
  type SetupPresetV1,
  type WorkspaceOption
} from './protocol'
import { compactDiagnosticError } from './sanitize'

export type FetchLike = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; signal?: AbortSignal }
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>

export type ActionDeps = {
  platform?: NodeJS.Platform
  fetchFn?: FetchLike
  execFileWithStdin?: (
    file: string,
    args: readonly string[],
    stdinText: string,
    options?: { timeout?: number; env?: NodeJS.ProcessEnv }
  ) => Promise<ExecResult>
  pickFile?: () => Promise<string | null>
  readFileText?: (filePath: string) => string
  existsSync?: (path: string) => boolean
  mkdirSync?: (path: string, options?: { recursive?: boolean }) => void
  writeFileSync?: (path: string, data: string, encoding: 'utf8') => void
  homedir?: () => string
  probeDeps?: ProbeDeps
  launchExternalTerminal?: (command: string, platform: NodeJS.Platform) => Promise<boolean>
}

/**
 * Executes a child process writing secret input strictly via stdin pipe.
 * Formula: Spawn execFile with windowsHide=true and write stdinText -> child.stdin.end().
 * Warning: Never place tokens or passwords in args; enforces timeout to prevent hangs.
 */
export function defaultExecFileWithStdin(
  file: string,
  args: readonly string[],
  stdinText: string,
  options: { timeout?: number; env?: NodeJS.ProcessEnv } = {}
): Promise<ExecResult> {
  const timeout = options.timeout ?? 8000
  return new Promise((resolve) => {
    const child = execFile(
      file,
      args,
      {
        encoding: 'utf8',
        timeout,
        windowsHide: true,
        env: options.env ?? process.env
      },
      (err, stdout, stderr) => {
        if (!err) {
          resolve({ ok: true, code: 0, stdout: stdout ?? '', stderr: stderr ?? '', timedOut: false })
          return
        }
        const errRec = err as Error & { code?: number | string; killed?: boolean }
        const timedOut = Boolean(errRec.killed) || /timed?\s*out/i.test(err.message)
        const code = typeof errRec.code === 'number' ? errRec.code : 1
        resolve({
          ok: false,
          code,
          stdout: stdout ?? '',
          stderr: stderr || err.message,
          timedOut
        })
      }
    )
    if (child.stdin) {
      child.stdin.end(stdinText)
    }
  })
}

/**
 * Opens an OS native JSON file picker without bundling native binaries.
 * Formula: Invoke powershell OpenFileDialog (win32), osascript (darwin), or zenity (linux).
 * Warning: Returns null when cancelled or dialog is unavailable.
 */
export function pickPresetSystemFile(platform: NodeJS.Platform = process.platform): Promise<string | null> {
  if (platform === 'win32') {
    const script = [
      '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
      'Add-Type -AssemblyName System.Windows.Forms',
      '$dlg = New-Object System.Windows.Forms.OpenFileDialog',
      "$dlg.Title = 'Select Setup Preset (.json)'",
      "$dlg.Filter = 'JSON files (*.json)|*.json|All files (*.*)|*.*'",
      'if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($dlg.FileName) }',
      '$dlg.Dispose()'
    ].join('\n')
    const encoded = Buffer.from(script, 'utf16le').toString('base64')
    return new Promise((resolve) => {
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', encoded],
        { timeout: 120_000, windowsHide: true, encoding: 'utf8' },
        (err, stdout) => {
          if (err) {
            resolve(null)
            return
          }
          const picked = stdout.trim()
          resolve(picked.length > 0 ? picked : null)
        }
      )
    })
  }

  if (platform === 'darwin') {
    const script = 'POSIX path of (choose file with prompt "Select Setup Preset (.json)")'
    return new Promise((resolve) => {
      execFile('osascript', ['-e', script], { timeout: 120_000, encoding: 'utf8' }, (err, stdout) => {
        if (err) {
          resolve(null)
          return
        }
        const picked = stdout.trim()
        resolve(picked.length > 0 ? picked : null)
      })
    })
  }

  return new Promise((resolve) => {
    execFile(
      'zenity',
      ['--file-selection', '--file-filter=JSON (*.json) | *.json'],
      { timeout: 120_000, encoding: 'utf8' },
      (err, stdout) => {
        if (err) {
          resolve(null)
          return
        }
        const picked = stdout.trim()
        resolve(picked.length > 0 ? picked : null)
      }
    )
  })
}

/**
 * Tests GitLab connectivity and token validity via GET /api/v4/user in RAM only.
 * Formula: Validate URL -> check non-empty token -> fetch /api/v4/user with 6s AbortController.
 * Warning: Never writes token to storage or logs; scrubs any error text before returning.
 */
export async function runGitLabTestConnection(
  hostUrl: string,
  tokenInput: string,
  lang: LanguageCode,
  deps: ActionDeps = {}
): Promise<GitLabTestResult> {
  const urlCheck = validateGitLabUrl(hostUrl)
  if (!urlCheck.valid) {
    return {
      ok: false,
      hostUrl,
      username: null,
      errorCode: urlCheck.errorCode,
      errorMessage: t(lang, `err.${urlCheck.errorCode ?? 'gitlab_url_malformed'}` as 'err.gitlab_url_malformed'),
      hintKey: null
    }
  }

  let token = (tokenInput ?? '').trim()
  if (!token) {
    return {
      ok: false,
      hostUrl: urlCheck.normalizedUrl,
      username: null,
      errorCode: 'token_empty',
      errorMessage: t(lang, 'err.token_empty'),
      hintKey: null
    }
  }

  const doFetch = deps.fetchFn ?? ((u, init) => fetch(u, init))
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 6000)

  try {
    const res = await doFetch(`${urlCheck.normalizedUrl}/api/v4/user`, {
      method: 'GET',
      headers: {
        'PRIVATE-TOKEN': token,
        Accept: 'application/json'
      },
      signal: controller.signal
    })

    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        hostUrl: urlCheck.normalizedUrl,
        username: null,
        errorCode: 'gitlab_unauthorized',
        errorMessage: t(lang, 'err.gitlab_unauthorized'),
        hintKey: 'hint.check_vpn_or_token'
      }
    }

    if (!res.ok) {
      return {
        ok: false,
        hostUrl: urlCheck.normalizedUrl,
        username: null,
        errorCode: `http_${res.status}`,
        errorMessage: `${t(lang, 'err.gitlab_network')} (HTTP ${res.status})`,
        hintKey: 'hint.check_vpn_or_token'
      }
    }

    const body = (await res.json()) as Record<string, unknown> | null
    const username = typeof body?.username === 'string' ? body.username : 'authenticated'
    return {
      ok: true,
      hostUrl: urlCheck.normalizedUrl,
      username,
      errorCode: null,
      errorMessage: null,
      hintKey: null
    }
  } catch (err) {
    const rawDetail = err instanceof Error ? err.message : String(err)
    const cleanDetail = compactDiagnosticError(rawDetail, 1)
    return {
      ok: false,
      hostUrl: urlCheck.normalizedUrl,
      username: null,
      errorCode: 'gitlab_network',
      errorMessage: cleanDetail
        ? `${t(lang, 'err.gitlab_network')} (${cleanDetail})`
        : t(lang, 'err.gitlab_network'),
      hintKey: 'hint.check_vpn_or_token'
    }
  } finally {
    clearTimeout(timer)
    token = ''
  }
}

/**
 * Authenticates glab CLI using stdin pipe and verifies live access before completion.
 * Formula: Locate glab -> execFile glab auth login --hostname <host> --stdin -> verifySingleItem.
 * Warning: Token is piped via stdin only and cleared in finally; never passed in argv.
 */
export async function runGitLabStdinLogin(
  hostUrl: string,
  tokenInput: string,
  lang: LanguageCode,
  deps: ActionDeps = {}
): Promise<{
  ok: boolean
  probe: ProbeItemResult | null
  errorCode: string | null
  message: string
  hintKey: string | null
}> {
  const urlCheck = validateGitLabUrl(hostUrl)
  if (!urlCheck.valid) {
    return {
      ok: false,
      probe: null,
      errorCode: urlCheck.errorCode,
      message: t(lang, `err.${urlCheck.errorCode ?? 'gitlab_url_malformed'}` as 'err.gitlab_url_malformed'),
      hintKey: null
    }
  }

  let token = (tokenInput ?? '').trim()
  if (!token) {
    return {
      ok: false,
      probe: null,
      errorCode: 'token_empty',
      message: t(lang, 'err.token_empty'),
      hintKey: null
    }
  }

  try {
    const preProbe = await verifySingleItem('tool.glab', urlCheck.normalizedUrl, deps.probeDeps)
    if (!preProbe.detectedPresent || !preProbe.resolvedBinaryPath) {
      return {
        ok: false,
        probe: preProbe,
        errorCode: 'glab_missing',
        message: t(lang, 'err.glab_missing'),
        hintKey: 'hint.open_new_terminal'
      }
    }

    const envCtx = await buildCombinedProbeEnv(deps.probeDeps)
    const runStdin = deps.execFileWithStdin ?? defaultExecFileWithStdin
    const hostname = extractHostname(urlCheck.normalizedUrl)
    const loginRes = await runStdin(
      preProbe.resolvedBinaryPath,
      ['auth', 'login', '--hostname', hostname, '--stdin'],
      `${token}\n`,
      { timeout: 10_000, env: envCtx.env }
    )

    if (!loginRes.ok) {
      const safeErr = compactDiagnosticError(loginRes.stderr || loginRes.stdout, 2)
      return {
        ok: false,
        probe: preProbe,
        errorCode: 'glab_login_failed',
        message: safeErr ?? t(lang, 'err.gitlab_unauthorized'),
        hintKey: 'hint.check_vpn_or_token'
      }
    }

    const verifiedProbe = await verifySingleItem('tool.glab', urlCheck.normalizedUrl, deps.probeDeps)
    if (!isProbeVerifiedComplete(verifiedProbe)) {
      return {
        ok: false,
        probe: verifiedProbe,
        errorCode: 'verify_incomplete',
        message: t(lang, 'err.verify_incomplete'),
        hintKey: verifiedProbe.needsShellRestart ? 'hint.open_new_terminal' : 'hint.check_vpn_or_token'
      }
    }

    return {
      ok: true,
      probe: verifiedProbe,
      errorCode: null,
      message: t(lang, 'gitlabLoginOk', { host: hostname }),
      hintKey: verifiedProbe.needsShellRestart ? 'hint.open_new_terminal' : null
    }
  } finally {
    token = ''
  }
}

/**
 * Queries Orca host for available local workspaces and focused context.
 * Formula: Read workspace.readContext + workspace.list, filtering to local hostId entries.
 * Warning: Swallows host call refusals safely when running in limited test hosts.
 */
export async function resolveLocalWorkspaces(orca: OrcaWorkerApi): Promise<{
  focusedWorkspaceId: string | null
  workspaces: WorkspaceOption[]
}> {
  let focusedWorkspaceId: string | null = null
  try {
    const ctx = await orca.host.call('workspace.readContext', {})
    focusedWorkspaceId = ctx?.workspaceId ?? null
  } catch {
    focusedWorkspaceId = null
  }

  const workspaces: WorkspaceOption[] = []
  try {
    const listRes = await orca.host.call('workspace.list', {})
    for (const ws of listRes.workspaces) {
      if (ws.hostId !== null && ws.hostId !== 'local') continue
      workspaces.push({
        id: ws.id,
        name: ws.name,
        kind: ws.kind,
        path: ws.path,
        focused: ws.id === focusedWorkspaceId
      })
    }
  } catch {
    // Host may omit workspace.list in minimal unit tests.
  }

  return { focusedWorkspaceId, workspaces }
}

/**
 * Selects the best local workspace id for spawning an interactive Orca terminal tab.
 * Formula: Prefer explicit selectedWorkspaceId -> focusedWorkspaceId -> first local workspace.
 * Warning: Returns null if no local workspace exists.
 */
export function pickEffectiveWorkspaceId(
  workspaces: readonly WorkspaceOption[],
  focusedWorkspaceId: string | null,
  selectedWorkspaceId: string | null
): string | null {
  if (selectedWorkspaceId && workspaces.some((w) => w.id === selectedWorkspaceId)) {
    return selectedWorkspaceId
  }
  if (focusedWorkspaceId && workspaces.some((w) => w.id === focusedWorkspaceId)) {
    return focusedWorkspaceId
  }
  return workspaces[0]?.id ?? null
}

/**
 * Opens an interactive OS terminal window outside Orca when no workspace is open.
 * Formula: Spawn platform terminal (cmd+powershell EncodedCommand / osascript / x-terminal-emulator).
 * Warning: Never throws; returns false when OS terminal launcher is unavailable.
 */
export function defaultLaunchExternalTerminal(
  command: string,
  platform: NodeJS.Platform = process.platform
): Promise<boolean> {
  if (platform === 'win32') {
    const encoded = Buffer.from(command, 'utf16le').toString('base64')
    return new Promise((resolve) => {
      execFile(
        'cmd.exe',
        ['/c', 'start', 'Orca Setup', 'powershell.exe', '-NoExit', '-EncodedCommand', encoded],
        { timeout: 8000, windowsHide: true },
        (err) => resolve(!err)
      )
    })
  }
  if (platform === 'darwin') {
    const escaped = command.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
    const script = `tell application "Terminal"\nactivate\ndo script "${escaped}"\nend tell`
    return new Promise((resolve) => {
      execFile('osascript', ['-e', script], { timeout: 8000 }, (err) => resolve(!err))
    })
  }
  return new Promise((resolve) => {
    execFile(
      'x-terminal-emulator',
      ['-e', 'sh', '-lc', `${command}; exec bash`],
      { timeout: 8000 },
      (err) => resolve(!err)
    )
  })
}

const ORCA_PLUGIN_SOURCES: Partial<
  Record<ItemId, { pluginKey: string; catalog: 'official' | 'community'; fallbackRepo: string }>
> = {
  'ui.vietnamese': {
    pluginKey: 'dohaidang.vietnamese',
    catalog: 'community',
    fallbackRepo: 'dohaidang/orca-vietnamese-plugin'
  },
  'ui.github-theme': {
    pluginKey: 'stablyai.orca-github-vscode-theme',
    catalog: 'official',
    fallbackRepo: 'stablyai/orca-github-vscode-theme'
  },
  'ui.vscode-themes': {
    pluginKey: 'stablyai.orca-vscode-default-themes',
    catalog: 'official',
    fallbackRepo: 'stablyai/orca-vscode-default-themes'
  },
  'plugin.git-control': {
    pluginKey: 'satangbudsai.git-control',
    catalog: 'community',
    fallbackRepo: 'satangbudsai/orca-git-extension'
  },
  'plugin.excalidraw': {
    pluginKey: 'stablyai.orca-excalidraw',
    catalog: 'official',
    fallbackRepo: 'stablyai/orca-excalidraw'
  },
  'plugin.openvpn-auto': {
    pluginKey: 'quanghau123.openvpn-auto',
    catalog: 'community',
    fallbackRepo: 'Quanghau123/orca-openvpn-auto'
  },
  'plugin.vps-manager': {
    pluginKey: 'quanghau123.vps-manager',
    catalog: 'community',
    fallbackRepo: 'Quanghau123/orca-vps-manager'
  }
}

function parseJsonObjectSafe(raw: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return null
    return parsed as Record<string, unknown>
  } catch {
    return null
  }
}

/**
 * Installs an Orca plugin via Orca CLI with explicit user-confirmed approval when required.
 * Formula: Try catalog install -> fallback to GitHub owner/repo if catalog missing -> return approval_required prompt or verify.
 * Warning: Never passes --approve unless explicitly supplied by the user clicking Approve & Install.
 */
export async function installOrcaPluginWithApproval(
  itemId: ItemId,
  approveFingerprint: string | undefined,
  lang: LanguageCode,
  deps: ActionDeps = {}
): Promise<{
  ok: boolean
  status: 'installed' | 'approval_required' | 'error'
  probe: ProbeItemResult | null
  message: string
  approval?: PluginApprovalPrompt
}> {
  const src = ORCA_PLUGIN_SOURCES[itemId]
  if (!src) {
    return {
      ok: false,
      status: 'error',
      probe: null,
      message: t(lang, 'pluginInstallFailed', { detail: 'Unsupported plugin item' })
    }
  }

  const platform = deps.platform ?? process.platform
  const run = deps.probeDeps?.execFileAsync ?? defaultExecFileAsync
  const fileExists = deps.existsSync ?? existsSync
  const envCtx = await buildCombinedProbeEnv(deps.probeDeps)
  const orcaBin = await resolveOrcaCli(platform, envCtx, run, fileExists)
  const cliEnv = buildOrcaCliEnv(envCtx.env)

  const runInstall = async (target: string, withCatalog: boolean) => {
    const args = ['plugin', 'install', target]
    if (withCatalog) args.push('--catalog', src.catalog)
    args.push('--json')
    if (approveFingerprint) args.push('--approve', approveFingerprint)
    return runResolvedCommand(run, orcaBin, args, platform, { timeout: 45_000, env: cliEnv })
  }

  let targetUsed = src.pluginKey
  let res = await runInstall(src.pluginKey, true)
  let parsed = parseJsonObjectSafe(res.stdout)

  const errObj = parsed?.error as Record<string, unknown> | undefined
  const errCode = typeof errObj?.code === 'string' ? errObj.code : ''
  if (!res.ok && errCode !== 'approval_required') {
    targetUsed = src.fallbackRepo
    res = await runInstall(src.fallbackRepo, false)
    parsed = parseJsonObjectSafe(res.stdout)
  }

  if (parsed?.ok === true) {
    const verified = await verifySingleItem(itemId, 'https://gitlab.com', deps.probeDeps)
    const defTitle = itemTitle(lang, itemId)
    return {
      ok: true,
      status: 'installed',
      probe: verified,
      message: t(lang, 'pluginInstallOk', { name: defTitle })
    }
  }

  const finalErr = parsed?.error as Record<string, unknown> | undefined
  const finalCode = typeof finalErr?.code === 'string' ? finalErr.code : ''
  if (finalCode === 'approval_required') {
    const data = (finalErr?.data ?? {}) as Record<string, unknown>
    const grants = (data.grants ?? {}) as Record<string, unknown>
    const caps = Array.isArray(grants.capabilities)
      ? grants.capabilities
          .filter((c): c is Record<string, unknown> => typeof c === 'object' && c !== null)
          .map((c) => (typeof c.description === 'string' ? c.description : String(c.kind ?? '')))
          .filter(Boolean)
      : []
    const execDesc = typeof grants.executionDescription === 'string' ? grants.executionDescription : ''
    const grantsSummary = execDesc ? [execDesc, ...caps] : caps
    const sourceObj = (data.source ?? {}) as Record<string, unknown>
    const publisher =
      typeof sourceObj.publisher === 'string' ? sourceObj.publisher : src.pluginKey.split('.')[0]
    const sourceLabel =
      typeof sourceObj.repository === 'string' ? sourceObj.repository : targetUsed
    const fingerprint =
      typeof data.approvalFingerprint === 'string' ? data.approvalFingerprint : ''
    const pluginName = typeof data.name === 'string' ? data.name : src.pluginKey
    const version = typeof data.version === 'string' ? data.version : ''

    return {
      ok: false,
      status: 'approval_required',
      probe: null,
      message: t(lang, 'pluginApprovalTitle'),
      approval: {
        itemId,
        pluginKey: src.pluginKey,
        name: pluginName,
        version,
        fingerprint,
        publisher,
        sourceLabel,
        grantsSummary,
        targetRef: targetUsed
      }
    }
  }

  const rawDetail =
    (typeof finalErr?.message === 'string' ? finalErr.message : '') ||
    res.stderr ||
    res.stdout ||
    'Unknown install error'
  const cleanDetail = compactDiagnosticError(rawDetail, 2) ?? 'Install failed'
  return {
    ok: false,
    status: 'error',
    probe: null,
    message: t(lang, 'pluginInstallFailed', { detail: cleanDetail })
  }
}

/**
 * Opens an interactive terminal tab (or external OS terminal when no workspace is open).
 * Formula: Resolve local workspace -> try terminal.create -> fallback to external OS terminal.
 * Warning: Never runs UAC/sudo/OAuth invisibly; user observes progress and triggers Verify Now.
 */
export async function launchInteractiveInstall(
  orca: OrcaWorkerApi,
  itemId: ItemId,
  mode: 'package' | 'oauth',
  gitlabHostUrl: string,
  selectedWorkspaceId: string | null,
  lang: LanguageCode,
  platform: NodeJS.Platform,
  deps: ActionDeps = {}
): Promise<{ launched: boolean; terminalId: string | null; command: string; message: string }> {
  const spec = getInstallSpec(itemId, platform, mode, gitlabHostUrl)
  const { focusedWorkspaceId, workspaces } = await resolveLocalWorkspaces(orca)
  const workspaceId = pickEffectiveWorkspaceId(workspaces, focusedWorkspaceId, selectedWorkspaceId)

  if (workspaceId) {
    const def = CATALOG_ITEM_MAP[itemId]
    const title = `Setup: ${def.presetTag}`
    try {
      const created = await orca.host.call('terminal.create', {
        workspaceId,
        title,
        command: spec.command
      })

      if (orca.host.has('terminal.focus')) {
        try {
          await orca.host.call('terminal.focus', { terminalId: created.terminalId })
        } catch {
          // Non-fatal if desktop focus is unavailable in headless check mode.
        }
      }

      return {
        launched: true,
        terminalId: created.terminalId,
        command: spec.command,
        message: t(lang, 'installLaunchedNotice')
      }
    } catch {
      // Fall through to external OS terminal if Orca workspace terminal creation fails.
    }
  }

  const launchExternal = deps.launchExternalTerminal ?? defaultLaunchExternalTerminal
  const externalOk = await launchExternal(spec.command, platform)
  if (externalOk) {
    return {
      launched: true,
      terminalId: null,
      command: spec.command,
      message: t(lang, 'externalTerminalLaunchedNotice')
    }
  }

  return {
    launched: false,
    terminalId: null,
    command: spec.command,
    message: t(lang, 'noWorkspaceError')
  }
}

/**
 * Creates a clean starter SOUL.md for bot Gengar only if missing or empty.
 * Formula: Check ~/.orca/bots/gengar/SOUL.md -> abort if non-empty -> write scrubbed template.
 * Warning: Never overwrites existing SOUL.md (BR-05) and never reads or writes MEMORY.md.
 */
export function scaffoldBotSoulTemplate(
  preset: SetupPresetV1 | null,
  deps: ActionDeps = {}
): { created: boolean; path: string; reason: 'created' | 'already_exists' } {
  const home = (deps.homedir ?? homedir)()
  const fileExists = deps.existsSync ?? existsSync
  const readText = deps.readFileText ?? ((p: string) => readFileSync(p, 'utf8'))
  const ensureDir = deps.mkdirSync ?? ((p: string, opts?: { recursive?: boolean }) => mkdirSync(p, opts))
  const writeText = deps.writeFileSync ?? ((p: string, data: string, enc: 'utf8') => writeFileSync(p, data, enc))

  const soulPath = join(home, '.orca', 'bots', 'gengar', 'SOUL.md')
  if (fileExists(soulPath)) {
    try {
      const existing = readText(soulPath).trim()
      if (existing.length > 0) {
        return { created: false, path: soulPath, reason: 'already_exists' }
      }
    } catch {
      return { created: false, path: soulPath, reason: 'already_exists' }
    }
  }

  const content = sanitizeSoulMd(preset?.botTemplate?.soulMd) ?? DEFAULT_BOT_SOUL_TEMPLATE
  ensureDir(dirname(soulPath), { recursive: true })
  writeText(soulPath, `${content.trimEnd()}\n`, 'utf8')
  return { created: true, path: soulPath, reason: 'created' }
}

/**
 * Extracts a safe Whitelist-only PresetExportPreview from detected items on this machine.
 * Formula: Collect detected catalog tags + sanitized Gengar SOUL.md -> buildPresetExportPreview.
 * Warning: Never reads tokens, secrets, VPN/VPS data, git identity, or MEMORY.md.
 */
export function buildCurrentMachinePresetPreview(
  probes: Readonly<Record<ItemId, ProbeItemResult>>,
  lang: LanguageCode,
  deps: ActionDeps = {}
): PresetExportPreview {
  const platform = deps.platform ?? process.platform
  const home = (deps.homedir ?? homedir)()
  const fileExists = deps.existsSync ?? existsSync
  const readText = deps.readFileText ?? ((p: string) => readFileSync(p, 'utf8'))

  const uiPlugins: string[] = []
  const cliTools: string[] = []
  const aiAgents: string[] = []
  const skills: string[] = []
  const connectors: string[] = []

  for (const def of CATALOG_ITEMS) {
    const probe = probes[def.id]
    if (!probe || !probe.detectedPresent) continue
    if (def.groupId === 'ui_plugins') uiPlugins.push(def.presetTag)
    else if (def.groupId === 'cli_tools') cliTools.push(def.presetTag)
    else if (def.kind === 'ai_agent') aiAgents.push(def.presetTag)
    else if (def.kind === 'orca_connector') connectors.push(def.presetTag)
  }

  const voiceProbe = probes['voice.local-models']
  const voiceModels = voiceProbe?.detectedPresent ? ['whisper-tiny', 'silero-vad'] : []

  const soulPath = join(home, '.orca', 'bots', 'gengar', 'SOUL.md')
  let soulRaw: string | null = null
  if (fileExists(soulPath)) {
    try {
      soulRaw = readText(soulPath)
    } catch {
      soulRaw = null
    }
  }

  return buildPresetExportPreview(
    {
      name: `Orca Setup (${platform})`,
      sourceOs: platform,
      uiPlugins,
      cliTools,
      aiAgents,
      skills,
      botName: 'Gengar',
      soulMd: soulRaw,
      voiceModels,
      connectors
    },
    lang
  )
}

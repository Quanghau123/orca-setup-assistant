import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  buildCombinedProbeEnv,
  defaultExecFileAsync,
  hasPathEntry,
  type ExecResult,
  type PathDeps
} from './path-helper'
import {
  CATALOG_ITEM_MAP,
  CATALOG_ITEMS,
  extractHostname,
  type CatalogItemDef,
  type ItemId,
  type ProbeItemResult
} from './protocol'

export type ProbeDeps = PathDeps & {
  readdirSync?: (path: string) => string[]
  statSync?: (path: string) => { size: number; isDirectory(): boolean; isFile(): boolean }
  now?: () => number
}

export type InstallSpec = {
  command: string
  requiresInteractiveTerminal: boolean
  noteKey: string | null
}

type OrcaPluginRecord = {
  pluginKey: string
  version?: string
  status?: string
}

type OrcaConnectorRecord = {
  source: string
  signedIn: boolean
  tool?: string
  gap?: string
}

type OrcaProbeCache = {
  plugins: OrcaPluginRecord[]
  bots: { id: string; name: string }[]
  connectors: OrcaConnectorRecord[]
}

const PROBE_TIMEOUT_MS = 3000
const ORCA_CLI_TIMEOUT_MS = 8000

/**
 * Returns OS-specific installation or login command for an item without bundled binaries.
 * Formula: Map (itemId, platform, mode) to standard winget/brew/apt/npm/orca CLI command.
 * Warning: Never embeds credentials or tokens in generated commands.
 */
export function getInstallSpec(
  itemId: ItemId,
  platform: NodeJS.Platform,
  mode: 'package' | 'oauth' = 'package',
  gitlabHostUrl: string = 'https://gitlab.com'
): InstallSpec {
  const host = extractHostname(gitlabHostUrl)
  const winRefreshPath =
    "$env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')"

  if (mode === 'oauth') {
    if (itemId === 'tool.glab') {
      return {
        command:
          platform === 'win32'
            ? `powershell -NoProfile -Command "${winRefreshPath}; glab auth login --hostname ${host}"`
            : `glab auth login --hostname ${host}`,
        requiresInteractiveTerminal: true,
        noteKey: null
      }
    }
    if (itemId === 'tool.gh') {
      return {
        command:
          platform === 'win32'
            ? `powershell -NoProfile -Command "${winRefreshPath}; gh auth login"`
            : 'gh auth login',
        requiresInteractiveTerminal: true,
        noteKey: null
      }
    }
  }

  const def = CATALOG_ITEM_MAP[itemId]
  if (def.kind === 'orca_plugin' && def.pluginKey) {
    const communityCatalogIds = new Set<ItemId>([
      'ui.vietnamese',
      'plugin.git-control',
      'plugin.openvpn-auto',
      'plugin.vps-manager'
    ])
    const catalogFlag = communityCatalogIds.has(itemId) ? ' --catalog community' : ''
    return {
      command: `orca plugin install ${def.pluginKey}${catalogFlag}`,
      requiresInteractiveTerminal: true,
      noteKey: 'hint.run_admin_or_terminal'
    }
  }

  const table: Partial<Record<ItemId, Record<'win32' | 'darwin' | 'linux', string>>> = {
    'tool.git': {
      win32: 'winget install --id Git.Git -e --source winget --accept-package-agreements --accept-source-agreements',
      darwin: 'brew install git',
      linux: 'sudo apt-get update && sudo apt-get install -y git'
    },
    'tool.gh': {
      win32: 'winget install --id GitHub.cli -e --source winget --accept-package-agreements --accept-source-agreements',
      darwin: 'brew install gh',
      linux: 'sudo apt-get update && sudo apt-get install -y gh'
    },
    'tool.glab': {
      win32: 'winget install --id GLab.GLab -e --source winget --accept-package-agreements --accept-source-agreements',
      darwin: 'brew install glab',
      linux: 'sudo apt-get update && sudo apt-get install -y glab'
    },
    'tool.node': {
      win32: 'winget install --id OpenJS.NodeJS.LTS -e --source winget --accept-package-agreements --accept-source-agreements',
      darwin: 'brew install node',
      linux: 'sudo apt-get update && sudo apt-get install -y nodejs npm'
    },
    'tool.python': {
      win32: 'winget install --id Python.Python.3.12 -e --source winget --accept-package-agreements --accept-source-agreements',
      darwin: 'brew install python',
      linux: 'sudo apt-get update && sudo apt-get install -y python3 python3-pip'
    },
    'ai.claude': {
      win32: `powershell -NoProfile -Command "${winRefreshPath}; npm install -g @anthropic-ai/claude-code"`,
      darwin: 'npm install -g @anthropic-ai/claude-code',
      linux: 'npm install -g @anthropic-ai/claude-code'
    },
    'ai.codex': {
      win32: `powershell -NoProfile -Command "${winRefreshPath}; npm install -g @openai/codex"`,
      darwin: 'npm install -g @openai/codex',
      linux: 'npm install -g @openai/codex'
    },
    'ai.agy': {
      win32: 'echo "Download & install Antigravity IDE/CLI from https://antigravity.google"',
      darwin: 'echo "Download & install Antigravity IDE/CLI from https://antigravity.google"',
      linux: 'echo "Download & install Antigravity IDE/CLI from https://antigravity.google"'
    }
  }

  const osKey: 'win32' | 'darwin' | 'linux' =
    platform === 'win32' ? 'win32' : platform === 'darwin' ? 'darwin' : 'linux'
  const cmd = table[itemId]?.[osKey] ?? `echo "Check setup guide for ${itemId}"`

  return {
    command: cmd,
    requiresInteractiveTerminal: true,
    noteKey: 'hint.run_admin_or_terminal'
  }
}

function parseJsonSafe(raw: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return null
    return parsed as Record<string, unknown>
  } catch {
    return null
  }
}

function scoreOrcaCliCandidate(candidate: string, platform: NodeJS.Platform): number {
  const norm = candidate.replace(/\//g, '\\').toLowerCase()
  if (platform === 'win32') {
    if (norm.endsWith('\\resources\\bin\\orca.exe')) return 0
    if (norm.endsWith('\\bin\\orca.exe')) return 1
    if (norm.endsWith('\\resources\\bin\\orca.cmd')) return 2
    if (norm.endsWith('\\orca.exe') && !norm.endsWith('\\programs\\orca\\orca.exe')) return 3
    if (norm.endsWith('\\orca.cmd')) return 4
    return 10
  }
  if (norm.includes('/resources/bin/orca') || norm.endsWith('/bin/orca')) return 0
  if (norm.includes('/contents/macos/')) return 10
  return 1
}

export function buildOrcaCliEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const next = { ...env }
  delete next.ELECTRON_RUN_AS_NODE
  return next
}

export async function resolveOrcaCli(
  platform: NodeJS.Platform,
  envCtx: { env: NodeJS.ProcessEnv; processPath: string; freshUserPath: string },
  run: NonNullable<ProbeDeps['execFileAsync']>,
  fileExists: (p: string) => boolean
): Promise<string> {
  const locator = platform === 'win32' ? 'where.exe' : 'which'
  const res = await run(locator, ['orca'], { timeout: PROBE_TIMEOUT_MS, env: envCtx.env })
  const candidates = res.ok
    ? res.stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
    : []

  const expanded: string[] = []
  for (const c of candidates) {
    expanded.push(c)
    if (platform === 'win32' && /\\orca\.exe$/i.test(c)) {
      const siblingCli = join(dirname(c), 'resources', 'bin', 'orca.exe')
      if (fileExists(siblingCli)) expanded.push(siblingCli)
    }
  }

  if (expanded.length > 0) {
    const sorted = [...expanded].sort(
      (a, b) => scoreOrcaCliCandidate(a, platform) - scoreOrcaCliCandidate(b, platform)
    )
    if (scoreOrcaCliCandidate(sorted[0], platform) < 10) {
      return sorted[0]
    }
  }

  if (platform === 'win32') {
    const localAppData = envCtx.env.LOCALAPPDATA || ''
    if (localAppData) {
      const std = join(localAppData, 'Programs', 'orca', 'resources', 'bin', 'orca.exe')
      if (fileExists(std)) return std
    }
  }
  return 'orca'
}

export async function runResolvedCommand(
  run: NonNullable<ProbeDeps['execFileAsync']>,
  commandPath: string,
  args: readonly string[],
  platform: NodeJS.Platform,
  options: { timeout: number; env: NodeJS.ProcessEnv }
): Promise<ExecResult> {
  if (platform === 'win32' && /\.(cmd|bat)$/i.test(commandPath)) {
    return run('cmd.exe', ['/d', '/s', '/c', commandPath, ...args], options)
  }
  return run(commandPath, args, options)
}

function scoreWindowsExecutable(candidate: string): number {
  const lower = candidate.toLowerCase()
  if (lower.endsWith('.exe')) return 0
  if (lower.endsWith('.cmd')) return 1
  if (lower.endsWith('.bat')) return 2
  if (lower.endsWith('.ps1')) return 4
  return 3
}

async function fetchOrcaPlugins(
  orcaBin: string,
  platform: NodeJS.Platform,
  run: NonNullable<ProbeDeps['execFileAsync']>,
  env: NodeJS.ProcessEnv
): Promise<OrcaPluginRecord[]> {
  const res = await runResolvedCommand(run, orcaBin, ['plugin', 'list', '--json'], platform, {
    timeout: ORCA_CLI_TIMEOUT_MS,
    env: buildOrcaCliEnv(env)
  })
  if (!res.ok) return []
  const parsed = parseJsonSafe(res.stdout)
  const result = parsed?.result as Record<string, unknown> | undefined
  if (!result || !Array.isArray(result.plugins)) return []
  return result.plugins
    .filter((p): p is Record<string, unknown> => typeof p === 'object' && p !== null)
    .map((p) => ({
      pluginKey: typeof p.pluginKey === 'string' ? p.pluginKey : '',
      version: typeof p.version === 'string' ? p.version : undefined,
      status: typeof p.status === 'string' ? p.status : undefined
    }))
    .filter((p) => p.pluginKey.length > 0)
}

async function fetchOrcaBots(
  orcaBin: string,
  platform: NodeJS.Platform,
  run: NonNullable<ProbeDeps['execFileAsync']>,
  env: NodeJS.ProcessEnv
): Promise<{ id: string; name: string }[]> {
  const res = await runResolvedCommand(run, orcaBin, ['bot', 'list', '--json'], platform, {
    timeout: ORCA_CLI_TIMEOUT_MS,
    env: buildOrcaCliEnv(env)
  })
  if (!res.ok) return []
  const parsed = parseJsonSafe(res.stdout)
  const result = parsed?.result as Record<string, unknown> | undefined
  if (!result || !Array.isArray(result.bots)) return []
  return result.bots
    .filter((b): b is Record<string, unknown> => typeof b === 'object' && b !== null)
    .map((b) => ({
      id: typeof b.id === 'string' ? b.id : '',
      name: typeof b.name === 'string' ? b.name : ''
    }))
    .filter((b) => b.name.length > 0)
}

async function fetchOrcaConnectors(
  orcaBin: string,
  platform: NodeJS.Platform,
  run: NonNullable<ProbeDeps['execFileAsync']>,
  env: NodeJS.ProcessEnv
): Promise<OrcaConnectorRecord[]> {
  const res = await runResolvedCommand(run, orcaBin, ['bot', 'connectors', '--json'], platform, {
    timeout: ORCA_CLI_TIMEOUT_MS,
    env: buildOrcaCliEnv(env)
  })
  if (!res.ok) return []
  const parsed = parseJsonSafe(res.stdout)
  const result = parsed?.result as Record<string, unknown> | undefined
  if (!result || !Array.isArray(result.services)) return []
  return result.services
    .filter((s): s is Record<string, unknown> => typeof s === 'object' && s !== null)
    .map((s) => ({
      source: typeof s.source === 'string' ? s.source : '',
      signedIn: Boolean(s.signedIn),
      tool: typeof s.tool === 'string' ? s.tool : undefined,
      gap: typeof s.gap === 'string' ? s.gap : undefined
    }))
    .filter((s) => s.source.length > 0)
}

function matchPluginRecord(
  plugins: readonly OrcaPluginRecord[],
  expectedKey: string
): OrcaPluginRecord | null {
  const exact = plugins.find((p) => p.pluginKey === expectedKey)
  if (exact) return exact
  return plugins.find((p) => p.pluginKey.endsWith(`.${expectedKey}`)) ?? null
}

async function resolveExecutable(
  names: readonly string[],
  platform: NodeJS.Platform,
  combinedEnv: NodeJS.ProcessEnv,
  processPath: string,
  freshUserPath: string,
  run: NonNullable<ProbeDeps['execFileAsync']>
): Promise<{
  binaryName: string | null
  resolvedPath: string | null
  inProcessPath: boolean
  inUserPath: boolean
}> {
  const locator = platform === 'win32' ? 'where.exe' : 'which'
  for (const name of names) {
    const res = await run(locator, [name], { timeout: PROBE_TIMEOUT_MS, env: combinedEnv })
    if (!res.ok) continue
    const candidates = res.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
    if (candidates.length === 0) continue
    const best =
      platform === 'win32'
        ? [...candidates].sort((a, b) => scoreWindowsExecutable(a) - scoreWindowsExecutable(b))[0]
        : candidates[0]
    const binDir = dirname(best)
    const inProcessPath = hasPathEntry(processPath, binDir, platform)
    const inUserPath =
      inProcessPath || (platform === 'win32' && hasPathEntry(freshUserPath, binDir, platform))
    return { binaryName: name, resolvedPath: best, inProcessPath, inUserPath }
  }
  return { binaryName: null, resolvedPath: null, inProcessPath: false, inUserPath: false }
}

function extractVersionLine(res: ExecResult): string | null {
  const raw = (res.stdout || res.stderr || '').trim()
  if (!raw) return null
  const firstLine = raw.split(/\r?\n/)[0]?.trim() ?? ''
  return firstLine.length > 80 ? firstLine.slice(0, 80) : firstLine || null
}

function getSpeechModelsBaseDir(
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv,
  home: string
): string {
  if (platform === 'win32') {
    const appData = env.APPDATA || join(home, 'AppData', 'Roaming')
    return join(appData, 'orca', 'speech-models')
  }
  if (platform === 'darwin') {
    return join(home, 'Library', 'Application Support', 'orca', 'speech-models')
  }
  const configHome = env.XDG_CONFIG_HOME || join(home, '.config')
  return join(configHome, 'orca', 'speech-models')
}

function hasNonEmptyModelFolder(
  baseDir: string,
  prefix: string,
  deps: {
    exists: (p: string) => boolean
    readdir: (p: string) => string[]
    stat: (p: string) => { size: number; isDirectory(): boolean; isFile(): boolean }
  }
): boolean {
  if (!deps.exists(baseDir)) return false
  let entries: string[]
  try {
    entries = deps.readdir(baseDir)
  } catch {
    return false
  }
  for (const name of entries) {
    if (!name.toLowerCase().startsWith(prefix)) continue
    const dirPath = join(baseDir, name)
    try {
      const files = deps.readdir(dirPath)
      const hasModelFile = files.some((f) => {
        const st = deps.stat(join(dirPath, f))
        return st.isFile() && st.size > 0
      })
      if (hasModelFile) return true
    } catch {
      continue
    }
  }
  return false
}

async function probeItemWithContext(
  def: CatalogItemDef,
  gitlabHostUrl: string,
  platform: NodeJS.Platform,
  envCtx: { env: NodeJS.ProcessEnv; processPath: string; freshUserPath: string },
  cache: OrcaProbeCache,
  deps: ProbeDeps,
  allowAnyGitLabHost = false
): Promise<ProbeItemResult> {
  const now = (deps.now ?? Date.now)()
  const home = (deps.homedir ?? homedir)()
  const fileExists = deps.existsSync ?? existsSync
  const readDir = deps.readdirSync ?? ((p: string) => readdirSync(p))
  const readStat = deps.statSync ?? ((p: string) => statSync(p))
  const readText = deps.readFileSync ?? ((p: string, enc: 'utf8') => readFileSync(p, enc))
  const run = deps.execFileAsync ?? defaultExecFileAsync
  const installSpec = getInstallSpec(def.id, platform, 'package', gitlabHostUrl)

  const baseResult: ProbeItemResult = {
    id: def.id,
    groupId: def.groupId,
    detectedPresent: false,
    pathReady: false,
    authReady: !def.requiresAuth,
    needsShellRestart: false,
    detectedVersion: null,
    resolvedBinaryPath: null,
    installCommandHint: installSpec.command,
    noteCode: null,
    checkedAt: now
  }

  if (def.kind === 'orca_plugin' && def.pluginKey) {
    const match = matchPluginRecord(cache.plugins, def.pluginKey)
    if (!match) return baseResult
    return {
      ...baseResult,
      detectedPresent: true,
      pathReady: true,
      authReady: true,
      detectedVersion: match.version ?? match.status ?? 'installed'
    }
  }

  if ((def.kind === 'cli_tool' || def.kind === 'ai_agent') && def.binaryNames) {
    const located = await resolveExecutable(
      def.binaryNames,
      platform,
      envCtx.env,
      envCtx.processPath,
      envCtx.freshUserPath,
      run
    )
    if (!located.binaryName || !located.resolvedPath) return baseResult

    const verRes = await runResolvedCommand(run, located.resolvedPath, ['--version'], platform, {
      timeout: PROBE_TIMEOUT_MS,
      env: envCtx.env
    })
    const detectedPresent = verRes.ok || Boolean(located.resolvedPath)
    const pathReady = located.inProcessPath || located.inUserPath
    const needsShellRestart = detectedPresent && !located.inProcessPath && located.inUserPath

    let authReady = !def.requiresAuth
    let versionLabel = extractVersionLine(verRes)
    if (def.id === 'tool.gh' && detectedPresent) {
      const authRes = await runResolvedCommand(run, located.resolvedPath, ['auth', 'status'], platform, {
        timeout: PROBE_TIMEOUT_MS,
        env: envCtx.env
      })
      authReady = authRes.ok
    } else if (def.id === 'tool.glab' && detectedPresent) {
      const hostname = extractHostname(gitlabHostUrl)
      const authRes = await runResolvedCommand(
        run,
        located.resolvedPath,
        ['auth', 'status', '--hostname', hostname],
        platform,
        { timeout: PROBE_TIMEOUT_MS, env: envCtx.env }
      )
      authReady = authRes.ok
      if (!authReady && allowAnyGitLabHost && hostname === 'gitlab.com') {
        const anyRes = await runResolvedCommand(
          run,
          located.resolvedPath,
          ['auth', 'status'],
          platform,
          { timeout: PROBE_TIMEOUT_MS, env: envCtx.env }
        )
        if (anyRes.ok) {
          authReady = true
          const hostMatch = `${anyRes.stdout}\n${anyRes.stderr}`.match(/Logged in to\s+([^\s]+)/i)
          if (hostMatch?.[1] && versionLabel) {
            versionLabel = `${versionLabel} (${hostMatch[1]})`
          }
        }
      }
    }

    return {
      ...baseResult,
      detectedPresent,
      pathReady,
      authReady,
      needsShellRestart,
      detectedVersion: versionLabel,
      resolvedBinaryPath: located.resolvedPath,
      noteCode: needsShellRestart ? 'hint.open_new_terminal' : null
    }
  }

  if (def.id === 'bot.gengar-soul') {
    const soulPath = join(home, '.orca', 'bots', 'gengar', 'SOUL.md')
    const hasBot = cache.bots.some((b) => b.name.toLowerCase() === 'gengar')
    let hasSoul = false
    if (fileExists(soulPath)) {
      try {
        hasSoul = readText(soulPath, 'utf8').trim().length > 0
      } catch {
        hasSoul = false
      }
    }
    return {
      ...baseResult,
      detectedPresent: hasSoul,
      pathReady: hasBot || fileExists(join(home, '.orca', 'bots', 'gengar')),
      authReady: true,
      detectedVersion: hasSoul ? 'SOUL.md ready' : null,
      resolvedBinaryPath: hasSoul ? soulPath : null
    }
  }

  if (def.id === 'voice.local-models') {
    const speechDir = getSpeechModelsBaseDir(platform, envCtx.env, home)
    const fsOps = { exists: fileExists, readdir: readDir, stat: readStat }
    const hasWhisper = hasNonEmptyModelFolder(speechDir, 'whisper-tiny', fsOps)
    const hasVad = hasNonEmptyModelFolder(speechDir, 'silero-vad', fsOps)
    const bothReady = hasWhisper && hasVad
    return {
      ...baseResult,
      detectedPresent: bothReady,
      pathReady: fileExists(speechDir),
      authReady: true,
      detectedVersion: bothReady ? 'whisper-tiny + silero-vad' : hasWhisper ? 'whisper-tiny' : hasVad ? 'silero-vad' : null,
      resolvedBinaryPath: bothReady ? speechDir : null
    }
  }

  if (def.kind === 'orca_connector') {
    const sourceName = def.presetTag
    const connector = cache.connectors.find((c) => c.source.toLowerCase() === sourceName)
    if (connector) {
      return {
        ...baseResult,
        detectedPresent: true,
        pathReady: true,
        authReady: connector.signedIn,
        detectedVersion: connector.signedIn ? 'connected' : 'not signed in',
        noteCode: connector.signedIn ? null : 'hint.orca_settings_connector'
      }
    }
    if (def.id === 'connector.github') {
      const ghLocated = await resolveExecutable(
        ['gh'],
        platform,
        envCtx.env,
        envCtx.processPath,
        envCtx.freshUserPath,
        run
      )
      if (ghLocated.resolvedPath) {
        const ghAuth = await runResolvedCommand(
          run,
          ghLocated.resolvedPath,
          ['auth', 'status'],
          platform,
          { timeout: PROBE_TIMEOUT_MS, env: envCtx.env }
        )
        if (ghAuth.ok) {
          return {
            ...baseResult,
            detectedPresent: true,
            pathReady: true,
            authReady: true,
            detectedVersion: 'gh signed in',
            noteCode: null
          }
        }
      }
    }
    return { ...baseResult, noteCode: 'hint.orca_settings_connector' }
  }

  return baseResult
}

/**
 * Probes all catalog items in bounded parallel batches with 3s timeout per command.
 * Formula: Build combined PATH env + fetch shared Orca CLI lists once -> Promise.all across items.
 * Warning: Never throws; failures yield detectedPresent=false so UI remains responsive.
 */
export async function scanAllItems(
  gitlabHostUrl: string,
  deps: ProbeDeps = {}
): Promise<Record<ItemId, ProbeItemResult>> {
  const platform = deps.platform ?? process.platform
  const run = deps.execFileAsync ?? defaultExecFileAsync
  const fileExists = deps.existsSync ?? existsSync
  const envCtx = await buildCombinedProbeEnv(deps)
  const orcaBin = await resolveOrcaCli(platform, envCtx, run, fileExists)

  const [plugins, bots, connectors] = await Promise.all([
    fetchOrcaPlugins(orcaBin, platform, run, envCtx.env),
    fetchOrcaBots(orcaBin, platform, run, envCtx.env),
    fetchOrcaConnectors(orcaBin, platform, run, envCtx.env)
  ])
  const cache: OrcaProbeCache = { plugins, bots, connectors }

  const results = await Promise.all(
    CATALOG_ITEMS.map((def) =>
      probeItemWithContext(def, gitlabHostUrl, platform, envCtx, cache, deps, true)
    )
  )

  const map = {} as Record<ItemId, ProbeItemResult>
  for (const item of results) {
    map[item.id] = item
  }
  return map
}

/**
 * Incrementally probes a single catalog item (<500ms typical) for step-level verification.
 * Formula: Fetch only the Orca CLI query required for itemId's kind -> probeItemWithContext.
 * Warning: Used by verifyItem to satisfy BR-09 without re-scanning unrelated items.
 */
export async function verifySingleItem(
  itemId: ItemId,
  gitlabHostUrl: string,
  deps: ProbeDeps = {}
): Promise<ProbeItemResult> {
  const def = CATALOG_ITEM_MAP[itemId]
  const platform = deps.platform ?? process.platform
  const run = deps.execFileAsync ?? defaultExecFileAsync
  const envCtx = await buildCombinedProbeEnv(deps)

  const cache: OrcaProbeCache = { plugins: [], bots: [], connectors: [] }
  const fileExists = deps.existsSync ?? existsSync
  if (def.kind === 'orca_plugin') {
    const orcaBin = await resolveOrcaCli(platform, envCtx, run, fileExists)
    cache.plugins = await fetchOrcaPlugins(orcaBin, platform, run, envCtx.env)
  } else if (def.kind === 'bot_template') {
    const orcaBin = await resolveOrcaCli(platform, envCtx, run, fileExists)
    cache.bots = await fetchOrcaBots(orcaBin, platform, run, envCtx.env)
  } else if (def.kind === 'orca_connector') {
    const orcaBin = await resolveOrcaCli(platform, envCtx, run, fileExists)
    cache.connectors = await fetchOrcaConnectors(orcaBin, platform, run, envCtx.env)
  }

  return probeItemWithContext(def, gitlabHostUrl, platform, envCtx, cache, deps, false)
}

/**
 * Evaluates whether a ProbeItemResult satisfies real-world completion criteria (BR-09).
 * Formula: detectedPresent && pathReady && authReady.
 * Warning: Never mark an item completed unless this returns true.
 */
export function isProbeVerifiedComplete(probe: ProbeItemResult): boolean {
  return probe.detectedPresent && probe.pathReady && probe.authReady
}

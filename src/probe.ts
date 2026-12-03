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

  if (mode === 'oauth') {
    if (itemId === 'tool.glab') {
      return {
        command: `glab auth login --hostname ${host}`,
        requiresInteractiveTerminal: true,
        noteKey: null
      }
    }
    if (itemId === 'tool.gh') {
      return {
        command: 'gh auth login',
        requiresInteractiveTerminal: true,
        noteKey: null
      }
    }
  }

  const def = CATALOG_ITEM_MAP[itemId]
  if (def.kind === 'orca_plugin' && def.pluginKey) {
    return {
      command: `orca plugin install ${def.pluginKey}`,
      requiresInteractiveTerminal: true,
      noteKey: 'hint.run_admin_or_terminal'
    }
  }

  const table: Partial<Record<ItemId, Record<'win32' | 'darwin' | 'linux', string>>> = {
    'tool.git': {
      win32: 'winget install --id Git.Git -e --source winget',
      darwin: 'brew install git',
      linux: 'sudo apt-get update && sudo apt-get install -y git'
    },
    'tool.gh': {
      win32: 'winget install --id GitHub.cli -e --source winget',
      darwin: 'brew install gh',
      linux: 'sudo apt-get update && sudo apt-get install -y gh'
    },
    'tool.glab': {
      win32: 'winget install --id GLab.GLab -e --source winget',
      darwin: 'brew install glab',
      linux: 'sudo apt-get update && sudo apt-get install -y glab'
    },
    'tool.node': {
      win32: 'winget install --id OpenJS.NodeJS.LTS -e --source winget',
      darwin: 'brew install node',
      linux: 'sudo apt-get update && sudo apt-get install -y nodejs npm'
    },
    'tool.python': {
      win32: 'winget install --id Python.Python.3.12 -e --source winget',
      darwin: 'brew install python',
      linux: 'sudo apt-get update && sudo apt-get install -y python3 python3-pip'
    },
    'ai.claude': {
      win32: 'npm install -g @anthropic-ai/claude-code',
      darwin: 'npm install -g @anthropic-ai/claude-code',
      linux: 'npm install -g @anthropic-ai/claude-code'
    },
    'ai.codex': {
      win32: 'npm install -g @openai/codex',
      darwin: 'npm install -g @openai/codex',
      linux: 'npm install -g @openai/codex'
    },
    'ai.agy': {
      win32: 'winget search Antigravity || echo "Install Antigravity IDE from your team portal"',
      darwin: 'echo "Install Antigravity IDE/CLI from your team portal"',
      linux: 'echo "Install Antigravity IDE/CLI from your team portal"'
    },
    'ai.aiagent': {
      win32: 'agy plugin list || echo "Install AIAgent into ~/.gemini/config/plugins/aiagent"',
      darwin: 'agy plugin list || echo "Install AIAgent into ~/.gemini/config/plugins/aiagent"',
      linux: 'agy plugin list || echo "Install AIAgent into ~/.gemini/config/plugins/aiagent"'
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

async function fetchOrcaPlugins(
  run: NonNullable<ProbeDeps['execFileAsync']>,
  env: NodeJS.ProcessEnv
): Promise<OrcaPluginRecord[]> {
  const res = await run('orca', ['plugin', 'list', '--json'], { timeout: PROBE_TIMEOUT_MS, env })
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
  run: NonNullable<ProbeDeps['execFileAsync']>,
  env: NodeJS.ProcessEnv
): Promise<{ id: string; name: string }[]> {
  const res = await run('orca', ['bot', 'list', '--json'], { timeout: PROBE_TIMEOUT_MS, env })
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
  run: NonNullable<ProbeDeps['execFileAsync']>,
  env: NodeJS.ProcessEnv
): Promise<OrcaConnectorRecord[]> {
  const res = await run('orca', ['bot', 'connectors', '--json'], { timeout: PROBE_TIMEOUT_MS, env })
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
    const firstLine = res.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean)
    if (!firstLine) continue
    const binDir = dirname(firstLine)
    const inProcessPath = hasPathEntry(processPath, binDir, platform)
    const inUserPath =
      inProcessPath || (platform === 'win32' && hasPathEntry(freshUserPath, binDir, platform))
    return { binaryName: name, resolvedPath: firstLine, inProcessPath, inUserPath }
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
  deps: ProbeDeps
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

    const verRes = await run(located.resolvedPath, ['--version'], {
      timeout: PROBE_TIMEOUT_MS,
      env: envCtx.env
    })
    const detectedPresent = verRes.ok || Boolean(located.resolvedPath)
    const pathReady = located.inProcessPath || located.inUserPath
    const needsShellRestart = detectedPresent && !located.inProcessPath && located.inUserPath

    let authReady = !def.requiresAuth
    if (def.id === 'tool.gh' && detectedPresent) {
      const authRes = await run(located.resolvedPath, ['auth', 'status'], {
        timeout: PROBE_TIMEOUT_MS,
        env: envCtx.env
      })
      authReady = authRes.ok
    } else if (def.id === 'tool.glab' && detectedPresent) {
      const hostname = extractHostname(gitlabHostUrl)
      const authRes = await run(
        located.resolvedPath,
        ['auth', 'status', '--hostname', hostname],
        { timeout: PROBE_TIMEOUT_MS, env: envCtx.env }
      )
      authReady = authRes.ok
    }

    return {
      ...baseResult,
      detectedPresent,
      pathReady,
      authReady,
      needsShellRestart,
      detectedVersion: extractVersionLine(verRes),
      resolvedBinaryPath: located.resolvedPath,
      noteCode: needsShellRestart ? 'hint.open_new_terminal' : null
    }
  }

  if (def.id === 'ai.aiagent') {
    const aiagentRoot = join(home, '.gemini', 'config', 'plugins', 'aiagent')
    const hasAgentsMd = fileExists(join(aiagentRoot, 'AGENTS.md'))
    const hasSkillsDir = fileExists(join(aiagentRoot, 'skills'))
    if (!hasAgentsMd && !hasSkillsDir) return baseResult
    return {
      ...baseResult,
      detectedPresent: true,
      pathReady: true,
      authReady: true,
      detectedVersion: 'installed',
      resolvedBinaryPath: aiagentRoot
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
    if (!connector) return baseResult
    return {
      ...baseResult,
      detectedPresent: true,
      pathReady: true,
      authReady: connector.signedIn,
      detectedVersion: connector.signedIn ? 'connected' : 'not signed in',
      noteCode: connector.signedIn ? null : 'hint.orca_settings_connector'
    }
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
  const envCtx = await buildCombinedProbeEnv(deps)

  const [plugins, bots, connectors] = await Promise.all([
    fetchOrcaPlugins(run, envCtx.env),
    fetchOrcaBots(run, envCtx.env),
    fetchOrcaConnectors(run, envCtx.env)
  ])
  const cache: OrcaProbeCache = { plugins, bots, connectors }

  const results = await Promise.all(
    CATALOG_ITEMS.map((def) =>
      probeItemWithContext(def, gitlabHostUrl, platform, envCtx, cache, deps)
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
  if (def.kind === 'orca_plugin') {
    cache.plugins = await fetchOrcaPlugins(run, envCtx.env)
  } else if (def.kind === 'bot_template') {
    cache.bots = await fetchOrcaBots(run, envCtx.env)
  } else if (def.kind === 'orca_connector') {
    cache.connectors = await fetchOrcaConnectors(run, envCtx.env)
  }

  return probeItemWithContext(def, gitlabHostUrl, platform, envCtx, cache, deps)
}

/**
 * Evaluates whether a ProbeItemResult satisfies real-world completion criteria (BR-09).
 * Formula: detectedPresent && pathReady && authReady.
 * Warning: Never mark an item completed unless this returns true.
 */
export function isProbeVerifiedComplete(probe: ProbeItemResult): boolean {
  return probe.detectedPresent && probe.pathReady && probe.authReady
}

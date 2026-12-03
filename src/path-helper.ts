import { execFile } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'

export type ExecResult = {
  ok: boolean
  code: number | null
  stdout: string
  stderr: string
  timedOut: boolean
}

export type PathDeps = {
  platform?: NodeJS.Platform
  env?: NodeJS.ProcessEnv
  homedir?: () => string
  existsSync?: (filePath: string) => boolean
  readFileSync?: (filePath: string, encoding: 'utf8') => string
  writeFileSync?: (filePath: string, data: string, encoding: 'utf8') => void
  execFileAsync?: (
    file: string,
    args: readonly string[],
    options?: { timeout?: number; env?: NodeJS.ProcessEnv }
  ) => Promise<ExecResult>
}

export type PathFixResult = {
  updated: boolean
  alreadyPresent: boolean
  targetFileOrKey: string
  detail: string
  needsShellRestart: boolean
}

const RC_MARKER_START = '# >>> setup-assistant-path >>>'
const RC_MARKER_END = '# <<< setup-assistant-path <<<'

/**
 * Executes a child process via execFile without shell interpolation and bounded timeout.
 * Formula: Wrap node:child_process execFile with windowsHide=true and configurable timeout.
 * Warning: Never pass secrets in args; never throws on non-zero exit (returns ExecResult).
 */
export function defaultExecFileAsync(
  file: string,
  args: readonly string[],
  options: { timeout?: number; env?: NodeJS.ProcessEnv } = {}
): Promise<ExecResult> {
  const timeout = options.timeout ?? 3000
  return new Promise((resolve) => {
    execFile(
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
        const errRecord = err as Error & { code?: number | string; killed?: boolean }
        const timedOut = Boolean(errRecord.killed) || /timed?\s*out/i.test(err.message)
        const code = typeof errRecord.code === 'number' ? errRecord.code : 1
        resolve({
          ok: false,
          code,
          stdout: stdout ?? '',
          stderr: stderr || err.message,
          timedOut
        })
      }
    )
  })
}

/**
 * Normalizes a directory entry for duplicate-free PATH comparisons across OSes.
 * Formula: Trim outer whitespace & trailing slashes; lowercase on win32, exact case on POSIX.
 * Warning: Preserves Windows drive root (e.g. C:\) when stripping trailing separators.
 */
export function normalizePathEntry(entry: string, platform: NodeJS.Platform): string {
  let clean = (entry ?? '').trim()
  if (!clean) return ''
  while (clean.length > 1 && (clean.endsWith('/') || clean.endsWith('\\'))) {
    if (platform === 'win32' && /^[A-Za-z]:[\\/]$/.test(clean)) break
    clean = clean.slice(0, -1)
  }
  return platform === 'win32' ? clean.toLowerCase() : clean
}

/**
 * Splits a PATH string into trimmed non-empty directory entries.
 * Formula: Use OS-appropriate separator (; on win32, : on POSIX).
 * Warning: Pure helper; never mutates environment variables.
 */
export function splitPathEntries(pathValue: string | undefined, platform: NodeJS.Platform): string[] {
  if (!pathValue) return []
  const sep = platform === 'win32' ? ';' : ':'
  return pathValue
    .split(sep)
    .map((part) => part.trim())
    .filter(Boolean)
}

/**
 * Checks whether targetDir already exists in pathValue using OS case rules.
 * Formula: Compare normalizePathEntry(entry, platform) === normalizePathEntry(targetDir, platform).
 * Warning: Returns false when targetDir normalizes to empty string.
 */
export function hasPathEntry(
  pathValue: string | undefined,
  targetDir: string,
  platform: NodeJS.Platform
): boolean {
  const needle = normalizePathEntry(targetDir, platform)
  if (!needle) return false
  return splitPathEntries(pathValue, platform).some(
    (entry) => normalizePathEntry(entry, platform) === needle
  )
}

/**
 * Returns standard installation directories commonly missed before terminal/app restart.
 * Formula: Enumerate OS-specific package manager and binary directories using env and homedir.
 * Warning: Does not check disk existence; caller filters via existsSync when probing.
 */
export function getStandardInstallDirs(
  platform: NodeJS.Platform,
  env: NodeJS.ProcessEnv,
  home: string
): string[] {
  if (platform === 'win32') {
    const programFiles = env.ProgramFiles || 'C:\\Program Files'
    const programFilesX86 = env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)'
    const localAppData = env.LOCALAPPDATA || join(home, 'AppData', 'Local')
    const appData = env.APPDATA || join(home, 'AppData', 'Roaming')
    return [
      join(localAppData, 'Programs', 'orca', 'resources', 'bin'),
      join(programFiles, 'glab'),
      join(programFiles, 'glab', 'bin'),
      join(programFiles, 'GitHub CLI'),
      join(programFiles, 'Git', 'cmd'),
      join(programFiles, 'nodejs'),
      join(programFilesX86, 'glab'),
      join(programFilesX86, 'glab', 'bin'),
      join(localAppData, 'Programs', 'glab'),
      join(localAppData, 'Programs', 'glab', 'bin'),
      join(localAppData, 'Programs', 'Git', 'cmd'),
      join(localAppData, 'Microsoft', 'WinGet', 'Links'),
      join(appData, 'npm'),
      join(home, 'scoop', 'shims'),
      join(home, '.local', 'bin'),
      join(home, 'bin')
    ]
  }
  if (platform === 'darwin') {
    return [
      '/Applications/Orca.app/Contents/Resources/bin',
      '/opt/homebrew/bin',
      '/usr/local/bin',
      join(home, '.local', 'bin'),
      join(home, '.npm-global', 'bin'),
      join(home, 'bin')
    ]
  }
  return [
    '/usr/local/bin',
    '/usr/bin',
    '/snap/bin',
    join(home, '.local', 'bin'),
    join(home, '.npm-global', 'bin'),
    join(home, 'bin')
  ]
}

/**
 * Reads the current User PATH from Windows Registry HKCU\Environment.
 * Formula: Execute reg.exe query HKCU\Environment /v Path and parse REG_* value column.
 * Warning: Returns empty string on non-win32 or when HKCU Path is absent.
 */
export async function readFreshUserPathOnWindows(deps: PathDeps = {}): Promise<string> {
  const platform = deps.platform ?? process.platform
  if (platform !== 'win32') return ''
  const run = deps.execFileAsync ?? defaultExecFileAsync
  const res = await run('reg.exe', ['query', 'HKCU\\Environment', '/v', 'Path'], { timeout: 2500 })
  if (!res.ok) return ''
  const lines = res.stdout.split(/\r?\n/)
  for (const line of lines) {
    const match = line.match(/^\s*Path\s+REG_(?:EXPAND_)?SZ\s+(.+)$/i)
    if (match && match[1]) return match[1].trim()
  }
  return ''
}

/**
 * Builds an augmented process env combining current PATH, fresh User PATH, and standard dirs.
 * Formula: Merge unique normalized entries into PATH without mutating global process.env.
 * Warning: Sets Path and PATH consistently on win32 so child processes see newly installed tools.
 */
export async function buildCombinedProbeEnv(
  deps: PathDeps = {}
): Promise<{ env: NodeJS.ProcessEnv; processPath: string; freshUserPath: string }> {
  const platform = deps.platform ?? process.platform
  const baseEnv = deps.env ?? process.env
  const home = (deps.homedir ?? homedir)()
  const fileExists = deps.existsSync ?? existsSync
  const sep = platform === 'win32' ? ';' : delimiter

  const processPath = baseEnv.PATH ?? baseEnv.Path ?? ''
  const freshUserPath = platform === 'win32' ? await readFreshUserPathOnWindows(deps) : ''
  const standardDirs = getStandardInstallDirs(platform, baseEnv, home).filter((dir) => {
    try {
      return fileExists(dir)
    } catch {
      return false
    }
  })

  const seen = new Set<string>()
  const merged: string[] = []
  const candidates = [
    ...splitPathEntries(processPath, platform),
    ...splitPathEntries(freshUserPath, platform),
    ...standardDirs
  ]

  for (const dir of candidates) {
    const key = normalizePathEntry(dir, platform)
    if (!key || seen.has(key)) continue
    seen.add(key)
    merged.push(dir)
  }

  const combinedPath = merged.join(sep)
  const nextEnv: NodeJS.ProcessEnv = { ...baseEnv, PATH: combinedPath }
  if (platform === 'win32') {
    nextEnv.Path = combinedPath
  }
  return { env: nextEnv, processPath, freshUserPath }
}

/**
 * Idempotently appends targetDir to Windows HKCU\Environment User PATH if absent.
 * Formula: Check hasPathEntry against fresh HKCU Path -> update via static PowerShell env script.
 * Warning: Never touches HKLM System PATH (no admin required) and never writes duplicate entries.
 */
export async function ensureUserPathOnWindows(
  targetDir: string,
  deps: PathDeps = {}
): Promise<PathFixResult> {
  const cleanDir = (targetDir ?? '').trim()
  if (!cleanDir) {
    return {
      updated: false,
      alreadyPresent: false,
      targetFileOrKey: 'HKCU\\Environment\\Path',
      detail: 'Missing target directory.',
      needsShellRestart: false
    }
  }

  const currentUserPath = await readFreshUserPathOnWindows(deps)
  if (hasPathEntry(currentUserPath, cleanDir, 'win32')) {
    return {
      updated: false,
      alreadyPresent: true,
      targetFileOrKey: 'HKCU\\Environment\\Path',
      detail: `${cleanDir} is already in HKCU\\Environment\\Path.`,
      needsShellRestart: false
    }
  }

  const nextEntries = [...splitPathEntries(currentUserPath, 'win32'), cleanDir]
  const nextPathValue = nextEntries.join(';')
  const run = deps.execFileAsync ?? defaultExecFileAsync
  const baseEnv = deps.env ?? process.env

  // Static script reads target value from env var to avoid any string interpolation.
  const psScript = "[Environment]::SetEnvironmentVariable('Path', $env:SETUP_NEXT_USER_PATH, 'User')"
  const encoded = Buffer.from(psScript, 'utf16le').toString('base64')
  const res = await run(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
    { timeout: 5000, env: { ...baseEnv, SETUP_NEXT_USER_PATH: nextPathValue } }
  )

  if (!res.ok) {
    return {
      updated: false,
      alreadyPresent: false,
      targetFileOrKey: 'HKCU\\Environment\\Path',
      detail: res.stderr || 'Failed to update Windows User PATH.',
      needsShellRestart: false
    }
  }

  return {
    updated: true,
    alreadyPresent: false,
    targetFileOrKey: 'HKCU\\Environment\\Path',
    detail: `Added ${cleanDir} to User PATH (HKCU\\Environment).`,
    needsShellRestart: true
  }
}

function selectShellRcFile(
  platform: NodeJS.Platform,
  home: string,
  env: NodeJS.ProcessEnv,
  fileExists: (p: string) => boolean
): string {
  const shell = (env.SHELL ?? '').toLowerCase()
  const candidates =
    platform === 'darwin' || shell.includes('zsh')
      ? [join(home, '.zshrc'), join(home, '.bashrc'), join(home, '.profile')]
      : [join(home, '.bashrc'), join(home, '.zshrc'), join(home, '.profile')]

  for (const candidate of candidates) {
    if (fileExists(candidate)) return candidate
  }
  return candidates[0]
}

/**
 * Idempotently appends targetDir inside a marked shell RC block on macOS/Linux.
 * Formula: Detect existing path inside RC markers -> replace/create marker block cleanly.
 * Warning: Never duplicates export lines across repeated retries.
 */
export function upsertShellRcPathBlock(targetDir: string, deps: PathDeps = {}): PathFixResult {
  const platform = deps.platform ?? process.platform
  const cleanDir = (targetDir ?? '').trim()
  if (!cleanDir) {
    return {
      updated: false,
      alreadyPresent: false,
      targetFileOrKey: 'shell-rc',
      detail: 'Missing target directory.',
      needsShellRestart: false
    }
  }

  const home = (deps.homedir ?? homedir)()
  const env = deps.env ?? process.env
  const fileExists = deps.existsSync ?? existsSync
  const readText = deps.readFileSync ?? ((p: string, enc: 'utf8') => readFileSync(p, enc))
  const writeText = deps.writeFileSync ?? ((p: string, data: string, enc: 'utf8') => writeFileSync(p, data, enc))

  const rcPath = selectShellRcFile(platform, home, env, fileExists)
  const existing = fileExists(rcPath) ? readText(rcPath, 'utf8') : ''
  const exportLine = `export PATH="${cleanDir.replace(/"/g, '\\"')}:$PATH"`

  const startIdx = existing.indexOf(RC_MARKER_START)
  const endIdx = existing.indexOf(RC_MARKER_END)

  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const blockBody = existing.slice(startIdx + RC_MARKER_START.length, endIdx)
    const lines = blockBody
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
    if (lines.includes(exportLine)) {
      return {
        updated: false,
        alreadyPresent: true,
        targetFileOrKey: rcPath,
        detail: `${cleanDir} is already configured in ${rcPath}.`,
        needsShellRestart: false
      }
    }
    const nextBlock = `${RC_MARKER_START}\n${[...lines, exportLine].join('\n')}\n${RC_MARKER_END}`
    const updatedContent =
      existing.slice(0, startIdx) + nextBlock + existing.slice(endIdx + RC_MARKER_END.length)
    writeText(rcPath, updatedContent, 'utf8')
    return {
      updated: true,
      alreadyPresent: false,
      targetFileOrKey: rcPath,
      detail: `Added ${cleanDir} to ${rcPath}.`,
      needsShellRestart: true
    }
  }

  if (existing.includes(exportLine)) {
    return {
      updated: false,
      alreadyPresent: true,
      targetFileOrKey: rcPath,
      detail: `${cleanDir} is already present in ${rcPath}.`,
      needsShellRestart: false
    }
  }

  const prefix = existing && !existing.endsWith('\n') ? `${existing}\n\n` : existing ? `${existing}\n` : ''
  const nextContent = `${prefix}${RC_MARKER_START}\n${exportLine}\n${RC_MARKER_END}\n`
  writeText(rcPath, nextContent, 'utf8')
  return {
    updated: true,
    alreadyPresent: false,
    targetFileOrKey: rcPath,
    detail: `Added ${cleanDir} to ${rcPath}.`,
    needsShellRestart: true
  }
}

/**
 * Dispatches idempotent PATH registration to Windows Registry or POSIX shell RC.
 * Formula: Route win32 -> ensureUserPathOnWindows; darwin/linux -> upsertShellRcPathBlock.
 * Warning: Purely additive to user-level config; never requires Administrator/sudo.
 */
export async function applyIdempotentPathFix(
  targetDir: string,
  deps: PathDeps = {}
): Promise<PathFixResult> {
  const platform = deps.platform ?? process.platform
  if (platform === 'win32') {
    return ensureUserPathOnWindows(targetDir, deps)
  }
  return upsertShellRcPathBlock(targetDir, deps)
}

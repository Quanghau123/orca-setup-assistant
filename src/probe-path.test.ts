import { join } from 'node:path'
import { assert, test } from 'orca/testing'
import {
  buildCombinedProbeEnv,
  ensureUserPathOnWindows,
  normalizePathEntry,
  upsertShellRcPathBlock
} from './path-helper'
import { scanAllItems } from './probe'
import { createDefaultWizardState, type SetupSnapshot } from './protocol'
import {
  compactDiagnosticError,
  maskUserHomePath,
  sanitizeDiagnosticReport,
  scrubSecrets
} from './sanitize'

test('scrubSecrets and sanitizeDiagnosticReport strip all tokens and usernames', () => {
  const dirty =
    'Bearer abcdefgh12345 glpat-secret1234 ghp_1234567890abcdef sk-1234567890abcdef xoxb-1234567890-abc https://git.local/api?private_token=tok999 C:\\Users\\quanghau\\file /Users/alice/app /home/bob/dev'
  const scrubbed = maskUserHomePath(scrubSecrets(dirty))

  assert.equal(scrubbed.includes('abcdefgh12345'), false)
  assert.equal(scrubbed.includes('glpat-'), false)
  assert.equal(scrubbed.includes('ghp_'), false)
  assert.equal(scrubbed.includes('sk-'), false)
  assert.equal(scrubbed.includes('xoxb-'), false)
  assert.equal(scrubbed.includes('tok999'), false)
  assert.equal(scrubbed.includes('quanghau'), false)
  assert.equal(scrubbed.includes('alice'), false)
  assert.equal(scrubbed.includes('bob'), false)

  const compact = compactDiagnosticError('line1 glpat-secret1234\nline2\nline3\nline4', 2)
  assert.equal(compact, 'line1 [REDACTED] | line2')

  const state = createDefaultWizardState(1000)
  state.items['tool.glab'] = {
    ...state.items['tool.glab'],
    status: 'error',
    lastErrorMessage: 'Auth failed with gho_1234567890abcdef at C:\\Users\\quanghau\\glab'
  }
  const snapshot: SetupSnapshot = {
    language: 'en',
    state,
    probes: {} as SetupSnapshot['probes'],
    preset: null,
    platform: 'win32',
    workspaces: [],
    selectedWorkspaceId: null,
    effectiveWorkspaceId: null,
    summaryCounts: { total: 22, completed: 0, skipped: 0, error: 1, notStarted: 21, progressPercent: 0 },
    lastScanAt: 1000,
    lastNotice: null
  }
  const report = sanitizeDiagnosticReport(snapshot, 'en', '2026-12-03T00:00:00Z')
  assert.equal(report.markdownText.includes('gho_'), false)
  assert.equal(report.markdownText.includes('quanghau'), false)
  assert.ok(report.markdownText.includes('[REDACTED]'))
  assert.ok(report.markdownText.includes('<user>'))
})

test('Windows User PATH and POSIX RC path updates are strictly idempotent', async () => {
  assert.equal(normalizePathEntry('C:\\Program Files\\glab\\bin\\', 'win32'), 'c:\\program files\\glab\\bin')
  assert.equal(normalizePathEntry('/opt/homebrew/bin/', 'darwin'), '/opt/homebrew/bin')

  let hkcuPath = 'C:\\Users\\tester\\bin'
  let writeCount = 0
  const winDeps = {
    platform: 'win32' as const,
    execFileAsync: async (file: string, args: readonly string[], opts?: { env?: NodeJS.ProcessEnv }) => {
      if (file === 'reg.exe' && args[0] === 'query') {
        return { ok: true, code: 0, stdout: `    Path    REG_EXPAND_SZ    ${hkcuPath}\r\n`, stderr: '', timedOut: false }
      }
      if (file === 'powershell.exe') {
        writeCount += 1
        hkcuPath = opts?.env?.SETUP_NEXT_USER_PATH ?? hkcuPath
        return { ok: true, code: 0, stdout: '', stderr: '', timedOut: false }
      }
      return { ok: false, code: 1, stdout: '', stderr: '', timedOut: false }
    }
  }

  const firstWin = await ensureUserPathOnWindows('C:\\Program Files\\glab\\bin', winDeps)
  const secondWin = await ensureUserPathOnWindows('c:\\program files\\glab\\bin\\', winDeps)
  assert.equal(firstWin.updated, true)
  assert.equal(secondWin.updated, false)
  assert.equal(secondWin.alreadyPresent, true)
  assert.equal(writeCount, 1)

  const bashrcPath = join('/home/dev', '.bashrc')
  const files: Record<string, string> = { [bashrcPath]: 'export FOO=1\n' }
  const posixDeps = {
    platform: 'linux' as const,
    homedir: () => '/home/dev',
    env: { SHELL: '/bin/bash' },
    existsSync: (p: string) => p in files,
    readFileSync: (p: string) => files[p],
    writeFileSync: (p: string, data: string) => {
      files[p] = data
    }
  }

  const firstRc = upsertShellRcPathBlock('/home/dev/.local/bin', posixDeps)
  const secondRc = upsertShellRcPathBlock('/home/dev/.local/bin', posixDeps)
  assert.equal(firstRc.updated, true)
  assert.equal(secondRc.updated, false)
  assert.equal(secondRc.alreadyPresent, true)
  assert.equal(files[bashrcPath].split('# >>> setup-assistant-path >>>').length, 2)
})

test('scanAllItems probes parallel items and flags needsShellRestart when in fresh User PATH only', async () => {
  const combined = await buildCombinedProbeEnv({
    platform: 'win32',
    env: { PATH: 'C:\\Windows\\System32' },
    homedir: () => 'C:\\Users\\dev',
    existsSync: () => false,
    execFileAsync: async (file) => {
      if (file === 'reg.exe') {
        return {
          ok: true,
          code: 0,
          stdout: '    Path    REG_EXPAND_SZ    C:\\Program Files\\glab\\bin\r\n',
          stderr: '',
          timedOut: false
        }
      }
      return { ok: false, code: 1, stdout: '', stderr: '', timedOut: false }
    }
  })
  assert.ok(combined.env.PATH?.includes('C:\\Program Files\\glab\\bin'))

  const probes = await scanAllItems('https://gitlab.com', {
    platform: 'win32',
    env: { PATH: 'C:\\Windows\\System32', APPDATA: 'C:\\Users\\dev\\AppData\\Roaming' },
    homedir: () => 'C:\\Users\\dev',
    now: () => 5000,
    existsSync: (p) =>
      p === 'C:\\Users\\dev\\.orca\\bots\\gengar\\SOUL.md' ||
      p === 'C:\\Users\\dev\\AppData\\Roaming\\orca\\speech-models',
    readdirSync: (p) => {
      if (p.endsWith('speech-models')) return ['whisper-tiny', 'silero-vad-v6.2']
      if (p.endsWith('whisper-tiny')) return ['whisper-tiny-Q8_0.gguf']
      if (p.endsWith('silero-vad-v6.2')) return ['silero-vad-v6.2-F32.gguf']
      return []
    },
    statSync: () => ({ size: 1024, isDirectory: () => false, isFile: () => true }),
    readFileSync: () => '# Gengar SOUL',
    execFileAsync: async (file, args) => {
      if (file === 'reg.exe') {
        return {
          ok: true,
          code: 0,
          stdout: '    Path    REG_EXPAND_SZ    C:\\Program Files\\glab\\bin\r\n',
          stderr: '',
          timedOut: false
        }
      }
      if (file === 'orca' && args[0] === 'plugin') {
        return {
          ok: true,
          code: 0,
          stdout: JSON.stringify({
            ok: true,
            result: { plugins: [{ pluginKey: 'dohaidang.vietnamese', version: '1.3.1', status: 'idle' }] }
          }),
          stderr: '',
          timedOut: false
        }
      }
      if (file === 'orca' && args[0] === 'bot' && args[1] === 'list') {
        return {
          ok: true,
          code: 0,
          stdout: JSON.stringify({ ok: true, result: { bots: [{ id: '1', name: 'Gengar' }] } }),
          stderr: '',
          timedOut: false
        }
      }
      if (file === 'orca' && args[0] === 'bot' && args[1] === 'connectors') {
        return {
          ok: true,
          code: 0,
          stdout: JSON.stringify({
            ok: true,
            result: { services: [{ source: 'github', signedIn: true }, { source: 'linear', signedIn: false }] }
          }),
          stderr: '',
          timedOut: false
        }
      }
      if (file === 'where.exe' && args[0] === 'glab') {
        return {
          ok: true,
          code: 0,
          stdout: 'C:\\Program Files\\glab\\bin\\glab.exe\r\n',
          stderr: '',
          timedOut: false
        }
      }
      if (file.endsWith('glab.exe') && args[0] === '--version') {
        return { ok: true, code: 0, stdout: 'glab version 1.46.0\n', stderr: '', timedOut: false }
      }
      if (file.endsWith('glab.exe') && args[0] === 'auth') {
        return { ok: true, code: 0, stdout: 'Logged in to gitlab.com\n', stderr: '', timedOut: false }
      }
      return { ok: false, code: 1, stdout: '', stderr: '', timedOut: false }
    }
  })

  assert.equal(probes['ui.vietnamese'].detectedPresent, true)
  assert.equal(probes['tool.glab'].detectedPresent, true)
  assert.equal(probes['tool.glab'].pathReady, true)
  assert.equal(probes['tool.glab'].needsShellRestart, true)
  assert.equal(probes['tool.glab'].authReady, true)
  assert.equal(probes['bot.gengar-soul'].detectedPresent, true)
  assert.equal(probes['voice.local-models'].detectedPresent, true)
  assert.equal(probes['connector.github'].authReady, true)
  assert.equal(probes['connector.linear'].authReady, false)
})

test('prefers .exe/.cmd over POSIX shims on Windows and detects self-hosted glab login in scanAllItems', async () => {
  const probes = await scanAllItems('https://gitlab.com', {
    platform: 'win32',
    env: {
      PATH: 'C:\\Windows\\System32;C:\\Users\\dev\\AppData\\Roaming\\npm',
      APPDATA: 'C:\\Users\\dev\\AppData\\Roaming',
      LOCALAPPDATA: 'C:\\Users\\dev\\AppData\\Local'
    },
    homedir: () => 'C:\\Users\\dev',
    now: () => 6000,
    existsSync: () => false,
    execFileAsync: async (file, args) => {
      if (file === 'reg.exe') {
        return { ok: true, code: 0, stdout: '', stderr: '', timedOut: false }
      }
      if (file === 'where.exe' && args[0] === 'orca') {
        return {
          ok: true,
          code: 0,
          stdout:
            'C:\\Users\\dev\\AppData\\Local\\Programs\\orca\\Orca.exe\r\nC:\\Users\\dev\\AppData\\Local\\Programs\\orca\\resources\\bin\\orca.cmd\r\nC:\\Users\\dev\\AppData\\Local\\Programs\\orca\\resources\\bin\\orca.exe\r\n',
          stderr: '',
          timedOut: false
        }
      }
      if (
        file === 'C:\\Users\\dev\\AppData\\Local\\Programs\\orca\\resources\\bin\\orca.exe' &&
        args[0] === 'plugin'
      ) {
        return {
          ok: true,
          code: 0,
          stdout: JSON.stringify({
            ok: true,
            result: { plugins: [{ pluginKey: 'dohaidang.vietnamese', version: '1.3.1', status: 'idle' }] }
          }),
          stderr: '',
          timedOut: false
        }
      }
      if (file === 'where.exe' && args[0] === 'claude') {
        return {
          ok: true,
          code: 0,
          stdout:
            'C:\\Users\\dev\\AppData\\Roaming\\npm\\claude\r\nC:\\Users\\dev\\AppData\\Roaming\\npm\\claude.cmd\r\n',
          stderr: '',
          timedOut: false
        }
      }
      if (file === 'cmd.exe' && args[3] === 'C:\\Users\\dev\\AppData\\Roaming\\npm\\claude.cmd') {
        return { ok: true, code: 0, stdout: '2.1.334 (Claude Code)\n', stderr: '', timedOut: false }
      }
      if (file === 'where.exe' && args[0] === 'glab') {
        return {
          ok: true,
          code: 0,
          stdout: 'C:\\Program Files\\glab\\glab.exe\r\n',
          stderr: '',
          timedOut: false
        }
      }
      if (file === 'C:\\Program Files\\glab\\glab.exe' && args[0] === '--version') {
        return { ok: true, code: 0, stdout: 'glab 1.133.0\n', stderr: '', timedOut: false }
      }
      if (file === 'C:\\Program Files\\glab\\glab.exe' && args[0] === 'auth') {
        if (args.includes('--hostname')) {
          return { ok: false, code: 1, stdout: '', stderr: 'not logged in to gitlab.com', timedOut: false }
        }
        return {
          ok: true,
          code: 0,
          stdout: 'gitam2.altamedia.vn\n  Logged in to gitam2.altamedia.vn as hau.nq\n',
          stderr: '',
          timedOut: false
        }
      }
      return { ok: false, code: 1, stdout: '', stderr: '', timedOut: false }
    }
  })

  assert.equal(probes['ui.vietnamese'].detectedPresent, true)
  assert.equal(probes['ui.vietnamese'].detectedVersion, '1.3.1')
  assert.equal(probes['ai.claude'].detectedVersion, '2.1.334 (Claude Code)')
  assert.equal(probes['tool.glab'].authReady, true)
  assert.equal(probes['tool.glab'].detectedVersion, 'glab 1.133.0 (gitam2.altamedia.vn)')
})

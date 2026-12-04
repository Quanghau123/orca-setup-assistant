import { join } from 'node:path'
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { CATALOG_ITEMS, type ItemId, type ProbeItemResult } from './protocol'
import { createWorker } from './worker'

function makeProbes(
  overrides: Partial<Record<ItemId, Partial<ProbeItemResult>>> = {}
): Record<ItemId, ProbeItemResult> {
  const out = {} as Record<ItemId, ProbeItemResult>
  for (const def of CATALOG_ITEMS) {
    out[def.id] = {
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
      checkedAt: 1000,
      ...(overrides[def.id] ?? {})
    }
  }
  return out
}

test('persists language & progress across sessions, enforces Language Gate and auto-marks preinstalled', async () => {
  const host = mockHost()
  const scanStub = async () =>
    makeProbes({
      'tool.git': { detectedPresent: true, pathReady: true, authReady: true, detectedVersion: 'git 2.45.0' }
    })

  const worker1 = await mountWorker(
    { default: createWorker({ platform: 'win32', now: () => 1000, scanAll: scanStub }) },
    { host }
  )

  // Language Gate blocks navigating away from language while unset (BR-01).
  const initial = await worker1.request('setup.getSnapshot')
  assert.equal(initial.language, null)
  assert.equal(initial.state.items['tool.git'].status, 'completed')
  assert.equal(initial.state.items['tool.git'].preinstalled, true)

  const blockedStep = await worker1.request('setup.setStep', { step: 'group_cli' })
  assert.equal(blockedStep.state.currentStep, 'language')

  // Selecting language unlocks Wizard and persists across restart (BR-10).
  const afterLang = await worker1.request('setup.setLanguage', { language: 'vi' })
  assert.equal(afterLang.language, 'vi')
  assert.equal(afterLang.state.currentStep, 'source')

  await worker1.request('setup.setItemDecision', { itemId: 'connector.linear', choice: 'no' })
  await worker1.deactivate()

  const worker2 = await mountWorker(
    { default: createWorker({ platform: 'win32', now: () => 2000, scanAll: scanStub }) },
    { host }
  )
  const resumed = await worker2.request('setup.getSnapshot')
  assert.equal(resumed.language, 'vi')
  assert.equal(resumed.state.items['connector.linear'].status, 'skipped')
  assert.equal(resumed.state.items['tool.git'].status, 'completed')
  await worker2.deactivate()
})

test('GitLab 3-stage uses stdin only, never leaks token, and enforces verifyItem before completed', async () => {
  const host = mockHost()
  const capturedExecs: { file: string; args: readonly string[]; stdinText: string }[] = []
  let glabAuthed = false

  const worker = await mountWorker(
    {
      default: createWorker({
        platform: 'win32',
        now: () => 3000,
        scanAll: async () =>
          makeProbes({
            'tool.glab': {
              detectedPresent: true,
              pathReady: true,
              authReady: false,
              resolvedBinaryPath: 'C:\\Program Files\\glab\\bin\\glab.exe'
            }
          }),
        verifyItem: async (id) =>
          makeProbes({
            'tool.glab': {
              detectedPresent: true,
              pathReady: true,
              authReady: glabAuthed,
              resolvedBinaryPath: 'C:\\Program Files\\glab\\bin\\glab.exe'
            }
          })[id],
        execFileWithStdin: async (file, args, stdinText) => {
          capturedExecs.push({ file, args, stdinText })
          return { ok: true, code: 0, stdout: '', stderr: '', timedOut: false }
        },
        probeDeps: {
          platform: 'win32',
          env: { PATH: 'C:\\Program Files\\glab\\bin' },
          execFileAsync: async (file, args) => {
            if (file === 'where.exe' && args[0] === 'glab') {
              return { ok: true, code: 0, stdout: 'C:\\Program Files\\glab\\bin\\glab.exe\r\n', stderr: '', timedOut: false }
            }
            if (file.endsWith('glab.exe') && args[0] === '--version') {
              return { ok: true, code: 0, stdout: 'glab 1.46.0\n', stderr: '', timedOut: false }
            }
            if (file.endsWith('glab.exe') && args[0] === 'auth') {
              return { ok: glabAuthed, code: glabAuthed ? 0 : 1, stdout: '', stderr: '', timedOut: false }
            }
            return { ok: false, code: 1, stdout: '', stderr: '', timedOut: false }
          }
        }
      })
    },
    { host }
  )

  await worker.request('setup.setLanguage', { language: 'en' })

  // If verify fails after stdin login, status MUST NOT become completed (BR-09).
  const secretToken = 'glpat-superSecretToken99'
  const failedLogin = await worker.request('setup.loginGitLabWithToken', {
    hostUrl: 'https://git.company.local',
    token: secretToken
  })
  assert.equal(failedLogin.ok, false)
  assert.equal(failedLogin.snapshot.state.items['tool.glab'].status, 'error')
  assert.equal(capturedExecs.length, 1)
  assert.equal(capturedExecs[0].args.includes(secretToken), false)
  assert.equal(capturedExecs[0].stdinText.trim(), secretToken)
  assert.equal(JSON.stringify(host.data().storage).includes(secretToken), false)

  // Now simulate real auth succeeding -> verify passes -> completed.
  glabAuthed = true
  const okLogin = await worker.request('setup.loginGitLabWithToken', {
    hostUrl: 'https://git.company.local',
    token: secretToken
  })
  assert.equal(okLogin.ok, true)
  assert.equal(okLogin.snapshot.state.items['tool.glab'].status, 'completed')
  assert.equal(JSON.stringify(host.data().storage).includes(secretToken), false)
  await worker.deactivate()
})

test('scaffoldBotSoul creates SOUL.md when missing and never overwrites existing file', async () => {
  const host = mockHost()
  const files: Record<string, string> = {}
  const soulPath = join('/home/dev', '.orca', 'bots', 'gengar', 'SOUL.md')

  const worker = await mountWorker(
    {
      default: createWorker({
        platform: 'linux',
        homedir: () => '/home/dev',
        existsSync: (p) => p in files,
        readFileText: (p) => files[p],
        mkdirSync: () => {},
        writeFileSync: (p, data) => {
          files[p] = data
        },
        scanAll: async () => makeProbes(),
        verifyItem: async (id) =>
          makeProbes({
            'bot.gengar-soul': {
              detectedPresent: Boolean(files[soulPath]),
              pathReady: true,
              authReady: true
            }
          })[id]
      })
    },
    { host }
  )

  const res1 = await worker.request('setup.scaffoldBotSoul')
  assert.equal(res1.created, true)
  assert.ok(files[soulPath].includes('Gengar'))

  files[soulPath] = '# Custom Existing SOUL\n'
  const res2 = await worker.request('setup.scaffoldBotSoul')
  assert.equal(res2.created, false)
  assert.equal(res2.reason, 'already_exists')
  assert.equal(files[soulPath], '# Custom Existing SOUL\n')
  await worker.deactivate()
})

test('markErrorAndSkip saves error state and verifyItem recovers to completed once live probe passes', async () => {
  const host = mockHost()
  let ghReady = false

  const worker = await mountWorker(
    {
      default: createWorker({
        platform: 'win32',
        now: () => 4000,
        scanAll: async () => makeProbes(),
        verifyItem: async (id) =>
          makeProbes({
            'tool.gh': {
              detectedPresent: ghReady,
              pathReady: ghReady,
              authReady: ghReady,
              detectedVersion: ghReady ? 'gh 2.50.0' : null
            }
          })[id]
      })
    },
    { host }
  )

  await worker.request('setup.setLanguage', { language: 'vi' })
  const errSnap = await worker.request('setup.markErrorAndSkip', {
    itemId: 'tool.gh',
    errorCode: 'network_timeout',
    errorMessage: 'Network failed with ghp_secretToken123456',
    remediationHintKey: 'hint.check_vpn_or_token'
  })
  assert.equal(errSnap.state.items['tool.gh'].status, 'error')
  assert.equal(errSnap.state.items['tool.gh'].lastErrorMessage?.includes('ghp_'), false)

  // Verify while still failing -> stays error (BR-09)
  const stillErr = await worker.request('setup.verifyItem', { itemId: 'tool.gh' })
  assert.equal(stillErr.state.items['tool.gh'].status, 'error')

  // Simulate fixed environment -> Verify transitions to completed
  ghReady = true
  const okSnap = await worker.request('setup.verifyItem', { itemId: 'tool.gh' })
  assert.equal(okSnap.state.items['tool.gh'].status, 'completed')
  assert.equal(okSnap.state.items['tool.gh'].lastErrorMessage, null)
  await worker.deactivate()
})

test('installOrcaPlugin falls back to GitHub repo and handles approval_required -> approve flow', async () => {
  const host = mockHost()
  const calls: string[][] = []
  let installed = false

  const worker = await mountWorker(
    {
      default: createWorker({
        platform: 'win32',
        now: () => 5000,
        scanAll: async () => makeProbes(),
        probeDeps: {
          platform: 'win32',
          env: { PATH: 'C:\\Windows\\System32' },
          execFileAsync: async (file, args) => {
            if (file === 'where.exe') {
              return { ok: true, code: 0, stdout: 'C:\\Orca\\resources\\bin\\orca.exe\n', stderr: '', timedOut: false }
            }
            if (args[0] === 'plugin' && args[1] === 'list') {
              return {
                ok: true,
                code: 0,
                stdout: JSON.stringify({
                  ok: true,
                  result: {
                    plugins: installed
                      ? [{ pluginKey: 'satangbudsai.git-control', version: '0.13.0', status: 'running' }]
                      : []
                  }
                }),
                stderr: '',
                timedOut: false
              }
            }
            if (args[0] === 'plugin' && args[1] === 'install') {
              calls.push([...args])
              if (args.includes('--catalog')) {
                return {
                  ok: false,
                  code: 1,
                  stdout: JSON.stringify({ ok: false, error: { code: 'catalog_not_found', message: 'Catalog not added' } }),
                  stderr: '',
                  timedOut: false
                }
              }
              if (!args.includes('--approve')) {
                return {
                  ok: false,
                  code: 3,
                  stdout: JSON.stringify({
                    ok: false,
                    error: {
                      code: 'approval_required',
                      message: 'Needs approval',
                      data: {
                        pluginKey: 'satangbudsai.git-control',
                        name: 'Git Control',
                        version: '0.13.0',
                        approvalFingerprint: 'ap1-testfp',
                        grants: {
                          executionDescription: 'Runs worker code',
                          capabilities: [{ kind: 'workspace:read', description: 'Read workspaces' }]
                        },
                        source: { publisher: 'satangbudsai', repository: 'github.com/satangbudsai/orca-git-extension' }
                      }
                    }
                  }),
                  stderr: '',
                  timedOut: false
                }
              }
              installed = true
              return { ok: true, code: 0, stdout: JSON.stringify({ ok: true }), stderr: '', timedOut: false }
            }
            return { ok: false, code: 1, stdout: '', stderr: '', timedOut: false }
          }
        }
      })
    },
    { host }
  )

  await worker.request('setup.setLanguage', { language: 'en' })
  const promptRes = await worker.request('setup.installOrcaPlugin', { itemId: 'plugin.git-control' })
  assert.equal(promptRes.ok, false)
  assert.equal(promptRes.status, 'approval_required')
  assert.equal(promptRes.approval?.fingerprint, 'ap1-testfp')
  assert.equal(promptRes.approval?.targetRef, 'satangbudsai/orca-git-extension')

  const doneRes = await worker.request('setup.installOrcaPlugin', {
    itemId: 'plugin.git-control',
    approveFingerprint: 'ap1-testfp'
  })
  assert.equal(doneRes.ok, true)
  assert.equal(doneRes.status, 'installed')
  assert.equal(doneRes.snapshot.state.items['plugin.git-control'].status, 'completed')
  assert.ok(calls.some((c) => c.includes('--approve') && c.includes('ap1-testfp')))
  await worker.deactivate()
})

test('installItem falls back to external OS terminal when no Orca workspace is open', async () => {
  const host = mockHost()
  const launchedCmds: string[] = []

  const worker = await mountWorker(
    {
      default: createWorker({
        platform: 'win32',
        now: () => 6000,
        scanAll: async () => makeProbes(),
        launchExternalTerminal: async (cmd) => {
          launchedCmds.push(cmd)
          return true
        }
      })
    },
    { host }
  )

  await worker.request('setup.setLanguage', { language: 'vi' })
  const res = await worker.request('setup.installItem', { itemId: 'tool.git', mode: 'package' })
  assert.equal(res.launched, true)
  assert.equal(res.terminalId, null)
  assert.equal(launchedCmds.length, 1)
  assert.ok(launchedCmds[0].includes('--accept-package-agreements'))
  await worker.deactivate()
})

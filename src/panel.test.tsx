import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
import { buildPresetExportPreview } from './preset'
import {
  CATALOG_ITEMS,
  createDefaultWizardState,
  type ItemId,
  type ProbeItemResult,
  type SetupSnapshot
} from './protocol'
import { sanitizeDiagnosticReport } from './sanitize'

function makeSnapshot(overrides: Partial<SetupSnapshot> = {}): SetupSnapshot {
  const probes = {} as Record<ItemId, ProbeItemResult>
  for (const def of CATALOG_ITEMS) {
    probes[def.id] = {
      id: def.id,
      groupId: def.groupId,
      detectedPresent: def.id === 'tool.git',
      pathReady: def.id === 'tool.git',
      authReady: !def.requiresAuth,
      needsShellRestart: false,
      detectedVersion: def.id === 'tool.git' ? '2.45.0' : null,
      resolvedBinaryPath: null,
      installCommandHint: null,
      noteCode: null,
      checkedAt: 1000
    }
  }
  const state = createDefaultWizardState(1000)
  return {
    language: null,
    state,
    probes,
    preset: null,
    platform: 'win32',
    workspaces: [{ id: 'ws_1', name: 'Gengar', kind: 'folder', path: 'C:\\ws', focused: true }],
    selectedWorkspaceId: null,
    effectiveWorkspaceId: 'ws_1',
    summaryCounts: { total: CATALOG_ITEMS.length, completed: 0, skipped: 0, error: 0, notStarted: CATALOG_ITEMS.length, progressPercent: 0 },
    lastScanAt: 1000,
    lastNotice: null,
    ...overrides
  }
}

test('Language Gate blocks Continue until language chosen and switches VI/EN consistently', async () => {
  let current = makeSnapshot()
  const host = mockHost({
    requests: {
      'setup.getSnapshot': () => current,
      'setup.setLanguage': ({ language }) => {
        current = {
          ...current,
          language,
          state: { ...current.state, currentStep: 'source' }
        }
        return current
      }
    }
  })

  const view = await mount(panel, { host })
  const continueBtn = view.find({ role: 'button', text: 'Continue' })
  assert.ok(continueBtn)
  assert.equal(continueBtn?.disabled, true)

  await view.select({ role: 'radiogroup' }, 'vi')
  const unlockedViBtn = view.find({ role: 'button', text: 'Tiếp tục' })
  assert.ok(unlockedViBtn)
  assert.equal(unlockedViBtn?.disabled, false)

  await view.press({ text: 'Tiếp tục' })
  assert.notEqual(view.find({ text: /Chọn nguồn cấu hình thiết lập/ }), null)
  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('GitLab self-hosted validates URL, masks token input, exports clean preset & diagnostic report via saveAs', async () => {
  const baseState = createDefaultWizardState(1000)
  baseState.currentStep = 'source'
  let current = makeSnapshot({ language: 'en', state: baseState })

  const host = mockHost({
    requests: {
      'setup.getSnapshot': () => current,
      'setup.setStep': ({ step }) => {
        current = { ...current, state: { ...current.state, currentStep: step } }
        return current
      },
      'setup.getExportPresetPreview': () =>
        buildPresetExportPreview(
          {
            sourceOs: 'win32',
            uiPlugins: ['dohaidang.vietnamese'],
            cliTools: ['git', 'glab'],
            aiAgents: [],
            skills: [],
            voiceModels: [],
            connectors: []
          },
          'en'
        ),
      'setup.updateGitLabConfig': ({ mode, hostUrl }) => {
        current = {
          ...current,
          state: {
            ...current.state,
            gitlabConfig: { mode, hostUrl: hostUrl ?? 'https://gitlab.com' }
          }
        }
        return current
      },
      'setup.testGitLabConnection': ({ hostUrl }) => ({
        ok: true,
        hostUrl,
        username: 'devuser',
        errorCode: null,
        errorMessage: null,
        hintKey: null
      }),
      'setup.setGroupDecision': ({ groupId, choice }) => {
        current = {
          ...current,
          state: {
            ...current.state,
            groupDecisions: { ...current.state.groupDecisions, [groupId]: choice }
          }
        }
        return current
      },
      'setup.buildDiagnosticReport': () => sanitizeDiagnosticReport(current, 'en', '2026-12-03T00:00:00Z')
    }
  })

  const view = await mount(panel, { host })

  // Preset Export 2-column preview & files.saveAs
  await view.toggle({ text: /Export Clean Preset/ })
  assert.notEqual(view.find({ text: /Included in Preset/ }), null)
  assert.notEqual(view.find({ text: /Automatically Excluded/ }), null)
  await view.press({ text: 'Export Clean Preset (.json)' })
  assert.equal(host.callsOf('files.saveAs').length, 1)

  // Move to CLI & GitLab step -> select Self-hosted -> test connection with masked token
  await view.press({ text: '3. CLI & GitLab' })
  await view.select({ label: 'GitLab Server Type' }, 'self_hosted')
  await view.type({ label: 'GitLab Server URL' }, 'https://git.company.local', { replace: true })
  const tokenInput = view.find({ label: 'Personal Access Token (RAM only — never written to disk)' })
  assert.equal(tokenInput?.props.type, 'password')
  await view.type(
    { label: 'Personal Access Token (RAM only — never written to disk)' },
    'glpat-testToken12345'
  )
  await view.press({ text: 'Test Connection' })
  assert.notEqual(view.find({ text: /Connected to https:\/\/git\.company\.local as @devuser/ }), null)

  // Move to Summary and export diagnostic report
  await view.press({ text: '6. Summary' })
  await view.press({ text: 'Export Diagnostic Report (.md)' })
  assert.equal(host.callsOf('files.saveAs').length, 2)

  // Fix / Setup Now from Summary jumps directly to the item's group step
  const fixBtn = view.find({ role: 'button', text: 'Fix / Setup Now' })
  assert.ok(fixBtn)
  await view.press(fixBtn!)
  assert.equal(view.find({ role: 'button', text: '2. UI & Plugins' })?.props.variant, 'solid')

  // Group-level No skips items immediately
  await view.press({ text: 'No, skip' })
  assert.notEqual(view.find({ text: /This group is currently Skipped/ }), null)

  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('item Yes immediately triggers install and item No disables install controls', async () => {
  const snap = makeSnapshot()
  snap.language = 'en'
  snap.state.currentStep = 'group_ui'
  snap.state.groupDecisions.ui_plugins = 'yes'
  const installCalls: string[] = []

  const host = mockHost({
    requests: {
      'setup.getSnapshot': () => snap,
      'setup.setItemDecision': ({ itemId, choice }) => {
        snap.state.items[itemId].userChoice = choice
        snap.state.items[itemId].status = choice === 'no' ? 'skipped' : 'not_started'
        return structuredClone(snap)
      },
      'setup.installOrcaPlugin': ({ itemId }) => {
        installCalls.push(itemId)
        snap.state.items[itemId].status = 'completed'
        snap.probes[itemId].detectedPresent = true
        snap.probes[itemId].pathReady = true
        snap.probes[itemId].authReady = true
        return {
          ok: true,
          status: 'installed',
          snapshot: structuredClone(snap),
          message: 'Installed'
        }
      }
    }
  })

  const view = await mount(panel, { host })
  const yesButtons = view.findAll({ role: 'button', text: 'Yes' })
  // First item in group_ui is ui.vietnamese
  await view.press(yesButtons[0])
  assert.deepEqual(installCalls, ['ui.vietnamese'])

  const noButtons = view.findAll({ role: 'button', text: 'No' })
  await view.press(noButtons[1])
  assert.equal(snap.state.items['ui.github-theme'].status, 'skipped')

  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})

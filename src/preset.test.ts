import { assert, test } from 'orca/testing'
import {
  buildCleanPreset,
  buildPresetExportPreview,
  parseAndValidatePreset,
  sanitizeSoulMd
} from './preset'

test('whitelist serializer strips secrets, VPN/VPS, git identity, chat history and MEMORY.md', () => {
  const dirtyPayload = JSON.stringify({
    version: 1,
    name: 'Team Standard',
    sourceOs: 'win32',
    uiPlugins: ['dohaidang.vietnamese', 'unknown-untrusted-plugin'],
    cliTools: ['git', 'glab'],
    aiAgents: ['claude', 'codex'],
    skills: ['aiagent'],
    botTemplate: {
      name: 'Gengar',
      soulMd: 'Home: C:\\Users\\quanghau\\work Token: glpat-abc1234567890'
    },
    voiceModels: ['whisper-tiny', 'silero-vad'],
    connectors: ['github', 'linear'],
    tokens: { gitlab: 'glpat-secret123456', github: 'ghp_secret123456789012', openai: 'sk-1234567890abcdef' },
    vpnProfiles: [{ host: '10.0.0.1', secret: 'xoxb-123456789012' }],
    vpsHosts: [{ ip: '1.2.3.4', password: 'pw' }],
    gitIdentity: { name: 'Private User', email: 'private@company.com' },
    chatHistory: ['secret message'],
    memoryMd: 'Private personal memories'
  })

  const parsed = parseAndValidatePreset(dirtyPayload, 'vi')
  assert.equal(parsed.valid, true)
  assert.ok(parsed.preset)

  const serialized = JSON.stringify(parsed.preset)
  assert.equal(serialized.includes('glpat-'), false)
  assert.equal(serialized.includes('ghp_'), false)
  assert.equal(serialized.includes('sk-'), false)
  assert.equal(serialized.includes('xoxb-'), false)
  assert.equal(serialized.includes('quanghau'), false)
  assert.equal(serialized.includes('private@company.com'), false)
  assert.equal(serialized.includes('Private personal memories'), false)
  assert.equal(serialized.includes('unknown-untrusted-plugin'), false)
  assert.deepEqual(parsed.preset?.uiPlugins, ['dohaidang.vietnamese'])
  assert.deepEqual(parsed.preset?.cliTools, ['git', 'glab'])
  assert.ok(parsed.preset?.botTemplate.soulMd?.includes('C:\\Users\\<user>\\work'))
  assert.ok(parsed.preset?.botTemplate.soulMd?.includes('[REDACTED]'))
})

test('rejects malformed JSON and unsupported preset version with localized message', () => {
  const malformed = parseAndValidatePreset('{ "version": 1, ', 'vi')
  assert.equal(malformed.valid, false)
  assert.ok(malformed.error?.includes('JSON'))

  const badVer = parseAndValidatePreset(JSON.stringify({ version: 2 }), 'en')
  assert.equal(badVer.valid, false)
  assert.ok(badVer.error?.includes('version'))
})

test('buildPresetExportPreview provides 2-column included and excluded summary', () => {
  const preview = buildPresetExportPreview(
    {
      sourceOs: 'darwin',
      uiPlugins: ['dohaidang.vietnamese'],
      cliTools: ['git', 'glab'],
      aiAgents: ['claude'],
      skills: ['aiagent'],
      botName: 'Gengar',
      soulMd: sanitizeSoulMd('Path /Users/alice/.orca/bots/gengar'),
      voiceModels: ['whisper-tiny'],
      connectors: ['github'],
      now: 123456
    },
    'en'
  )

  assert.equal(preview.preset.version, 1)
  assert.equal(preview.includedSections.length, 7)
  assert.equal(preview.excludedCategories.length, 4)
  assert.equal(preview.jsonText.includes('alice'), false)

  const direct = buildCleanPreset({
    sourceOs: 'linux',
    uiPlugins: ['vps-manager'],
    cliTools: ['glab'],
    aiAgents: [],
    skills: [],
    voiceModels: [],
    connectors: []
  })
  assert.deepEqual(direct.uiPlugins, ['vps-manager'])
})

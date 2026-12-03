import { t } from './i18n'
import {
  CATALOG_ITEMS,
  type LanguageCode,
  type PresetExportPreview,
  type PresetParseResult,
  type SetupPresetV1
} from './protocol'
import { maskUserHomePath, scrubSecrets } from './sanitize'

export const DEFAULT_BOT_SOUL_TEMPLATE = `# Gengar Bot Profile (Clean Template)

## Role & Mindset
- Senior software engineering and workflow assistant inside Orca.
- Communicates concisely, verifies facts from real files/outputs, and avoids guessing.

## Core Principles
- Follow the project's established architecture and conventions before writing code.
- Never store secrets, tokens, or personal credentials in workspace files or memory.
- Always report verification results accurately with observed commands and outputs.
`

/**
 * Strips known secret patterns and local OS usernames from template text.
 * Formula: Delegate to scrubSecrets and maskUserHomePath without mutating input.
 * Warning: Pure function; never reads environment files.
 */
export function sanitizeSoulMd(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  return maskUserHomePath(scrubSecrets(trimmed))
}

function normalizeWhitelistStringArray(raw: unknown, allowedSet?: ReadonlySet<string>): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const entry of raw) {
    if (typeof entry !== 'string') continue
    const clean = entry.trim()
    if (!clean || seen.has(clean)) continue
    if (allowedSet && !allowedSet.has(clean)) continue
    seen.add(clean)
    out.push(clean)
  }
  return out
}

const ALLOWED_UI_PLUGINS = new Set(
  CATALOG_ITEMS.filter((i) => i.groupId === 'ui_plugins').map((i) => i.presetTag)
)
const ALLOWED_CLI_TOOLS = new Set(
  CATALOG_ITEMS.filter((i) => i.groupId === 'cli_tools').map((i) => i.presetTag)
)
const ALLOWED_AI_AGENTS = new Set(
  CATALOG_ITEMS.filter((i) => i.groupId === 'ai_agents' && i.kind === 'ai_agent').map((i) => i.presetTag)
)
const ALLOWED_SKILLS = new Set(
  CATALOG_ITEMS.filter((i) => i.kind === 'ai_package').map((i) => i.presetTag)
)
const ALLOWED_VOICE_MODELS = new Set(['whisper-tiny', 'silero-vad', 'whisper-tiny+silero-vad'])
const ALLOWED_CONNECTORS = new Set(
  CATALOG_ITEMS.filter((i) => i.kind === 'orca_connector').map((i) => i.presetTag)
)

export type BuildPresetInput = {
  name?: string
  sourceOs: string
  uiPlugins: readonly string[]
  cliTools: readonly string[]
  aiAgents: readonly string[]
  skills: readonly string[]
  botName?: string
  soulMd?: string | null
  voiceModels: readonly string[]
  connectors: readonly string[]
  now?: number
}

/**
 * Builds a strict Whitelist-only SetupPresetV1 payload with zero sensitive fields.
 * Formula: Copy only the 7 whitelisted catalog arrays and sanitized bot SOUL.md template.
 * Warning: Never reads secrets, VPN/VPS configs, git user/email, chat history, or MEMORY.md.
 */
export function buildCleanPreset(input: BuildPresetInput): SetupPresetV1 {
  const cleanName = (input.name ?? '').trim() || 'Orca Standard Setup'
  const botName = (input.botName ?? '').trim() || 'Gengar'
  const cleanSoul = sanitizeSoulMd(input.soulMd) ?? DEFAULT_BOT_SOUL_TEMPLATE

  return {
    version: 1,
    createdAt: input.now ?? Date.now(),
    name: cleanName,
    sourceOs: input.sourceOs,
    uiPlugins: normalizeWhitelistStringArray(input.uiPlugins, ALLOWED_UI_PLUGINS),
    cliTools: normalizeWhitelistStringArray(input.cliTools, ALLOWED_CLI_TOOLS),
    aiAgents: normalizeWhitelistStringArray(input.aiAgents, ALLOWED_AI_AGENTS),
    skills: normalizeWhitelistStringArray(input.skills, ALLOWED_SKILLS),
    botTemplate: {
      name: botName,
      soulMd: cleanSoul
    },
    voiceModels: normalizeWhitelistStringArray(input.voiceModels, ALLOWED_VOICE_MODELS),
    connectors: normalizeWhitelistStringArray(input.connectors, ALLOWED_CONNECTORS)
  }
}

/**
 * Builds the 2-column Preset Export Preview (Included vs Excluded) and formatted JSON.
 * Formula: Construct clean preset first, then project included sections and fixed privacy exclusions.
 * Warning: Guaranteed safe to display and export via files.saveAs.
 */
export function buildPresetExportPreview(
  input: BuildPresetInput,
  lang: LanguageCode
): PresetExportPreview {
  const preset = buildCleanPreset(input)
  const includedSections: PresetExportPreview['includedSections'] = [
    { key: 'uiPlugins', items: preset.uiPlugins },
    { key: 'cliTools', items: preset.cliTools },
    { key: 'aiAgents', items: preset.aiAgents },
    { key: 'skills', items: preset.skills },
    {
      key: 'botTemplate',
      items: preset.botTemplate.soulMd ? [`${preset.botTemplate.name} (SOUL.md)`] : []
    },
    { key: 'voiceModels', items: preset.voiceModels },
    { key: 'connectors', items: preset.connectors }
  ]

  const excludedCategories = [
    t(lang, 'preset.exc.tokens'),
    t(lang, 'preset.exc.vpnVps'),
    t(lang, 'preset.exc.gitIdentity'),
    t(lang, 'preset.exc.chatHistory')
  ]

  return {
    preset,
    includedSections,
    excludedCategories,
    jsonText: JSON.stringify(preset, null, 2)
  }
}

/**
 * Parses and validates an imported SetupPresetV1 JSON string with strict whitelist stripping.
 * Formula: Parse JSON -> verify object & version === 1 -> rebuild via buildCleanPreset to drop unknown keys.
 * Warning: Rejects malformed JSON or unsupported versions with a localized user-friendly message.
 */
export function parseAndValidatePreset(rawJson: string, lang: LanguageCode): PresetParseResult {
  const trimmed = (rawJson ?? '').trim()
  if (!trimmed) {
    return {
      valid: false,
      error: t(lang, 'err.preset.invalidJson', { detail: 'empty input' }),
      preset: null
    }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'SyntaxError'
    return {
      valid: false,
      error: t(lang, 'err.preset.invalidJson', { detail }),
      preset: null
    }
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {
      valid: false,
      error: t(lang, 'err.preset.invalidJson', { detail: 'expected JSON object' }),
      preset: null
    }
  }

  const record = parsed as Record<string, unknown>
  if (record.version !== 1) {
    return {
      valid: false,
      error: t(lang, 'err.preset.badVersion'),
      preset: null
    }
  }

  const botRaw =
    typeof record.botTemplate === 'object' && record.botTemplate !== null
      ? (record.botTemplate as Record<string, unknown>)
      : {}

  const clean = buildCleanPreset({
    name: typeof record.name === 'string' ? record.name : 'Imported Preset',
    sourceOs: typeof record.sourceOs === 'string' ? record.sourceOs : 'unknown',
    uiPlugins: Array.isArray(record.uiPlugins) ? (record.uiPlugins as string[]) : [],
    cliTools: Array.isArray(record.cliTools) ? (record.cliTools as string[]) : [],
    aiAgents: Array.isArray(record.aiAgents) ? (record.aiAgents as string[]) : [],
    skills: Array.isArray(record.skills) ? (record.skills as string[]) : [],
    botName: typeof botRaw.name === 'string' ? botRaw.name : 'Gengar',
    soulMd: typeof botRaw.soulMd === 'string' ? botRaw.soulMd : null,
    voiceModels: Array.isArray(record.voiceModels) ? (record.voiceModels as string[]) : [],
    connectors: Array.isArray(record.connectors) ? (record.connectors as string[]) : [],
    now: typeof record.createdAt === 'number' ? record.createdAt : Date.now()
  })

  return { valid: true, error: null, preset: clean }
}

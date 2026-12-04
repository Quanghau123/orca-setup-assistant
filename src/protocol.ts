export {}

export type LanguageCode = 'vi' | 'en'

export type WizardStep =
  | 'language'
  | 'source'
  | 'group_ui'
  | 'group_cli'
  | 'group_ai'
  | 'group_orca'
  | 'summary'

export type GroupId = 'ui_plugins' | 'cli_tools' | 'ai_agents' | 'bot_voice_connectors'

export type ItemStatus = 'not_started' | 'skipped' | 'error' | 'completed'

export type DecisionChoice = 'yes' | 'no' | 'unset'

export type ItemId =
  | 'ui.vietnamese'
  | 'ui.github-theme'
  | 'ui.vscode-themes'
  | 'plugin.git-control'
  | 'plugin.excalidraw'
  | 'plugin.openvpn-auto'
  | 'plugin.vps-manager'
  | 'tool.git'
  | 'tool.gh'
  | 'tool.glab'
  | 'tool.node'
  | 'tool.python'
  | 'ai.claude'
  | 'ai.codex'
  | 'ai.agy'
  | 'bot.gengar-soul'
  | 'voice.local-models'
  | 'connector.github'
  | 'connector.linear'
  | 'connector.slack'
  | 'connector.google'

export type ItemKind =
  | 'orca_plugin'
  | 'cli_tool'
  | 'ai_agent'
  | 'bot_template'
  | 'voice_model'
  | 'orca_connector'

export type CatalogItemDef = {
  readonly id: ItemId
  readonly groupId: GroupId
  readonly kind: ItemKind
  readonly requiresAuth: boolean
  readonly hasGuide: boolean
  readonly pluginKey?: string
  readonly binaryNames?: readonly string[]
  readonly presetTag: string
}

export type StoredItemState = {
  id: ItemId
  groupId: GroupId
  userChoice: DecisionChoice
  status: ItemStatus
  preinstalled: boolean
  lastErrorCode: string | null
  lastErrorMessage: string | null
  remediationHintKey: string | null
  lastCheckedAt: number | null
}

export type GitLabConfig = {
  mode: 'gitlab.com' | 'self_hosted'
  hostUrl: string
}

export type WizardStateV1 = {
  version: 1
  currentStep: WizardStep
  presetSource: 'default' | 'imported'
  presetName: string | null
  groupDecisions: Record<GroupId, DecisionChoice>
  items: Record<ItemId, StoredItemState>
  gitlabConfig: GitLabConfig
  updatedAt: number
}

export type SetupPresetV1 = {
  version: 1
  createdAt: number
  name: string
  sourceOs: string
  uiPlugins: string[]
  cliTools: string[]
  aiAgents: string[]
  skills: string[]
  botTemplate: {
    name: string
    soulMd: string | null
  }
  voiceModels: string[]
  connectors: string[]
}

export type PresetSectionKey =
  | 'uiPlugins'
  | 'cliTools'
  | 'aiAgents'
  | 'skills'
  | 'botTemplate'
  | 'voiceModels'
  | 'connectors'

export type PresetExportPreview = {
  preset: SetupPresetV1
  includedSections: { key: PresetSectionKey; items: string[] }[]
  excludedCategories: string[]
  jsonText: string
}

export type PresetParseResult = {
  valid: boolean
  error: string | null
  preset: SetupPresetV1 | null
}

export type ProbeItemResult = {
  id: ItemId
  groupId: GroupId
  detectedPresent: boolean
  pathReady: boolean
  authReady: boolean
  needsShellRestart: boolean
  detectedVersion: string | null
  resolvedBinaryPath: string | null
  installCommandHint: string | null
  noteCode: string | null
  checkedAt: number
}

export type WorkspaceOption = {
  id: string
  name: string
  kind: 'worktree' | 'folder'
  path: string
  focused: boolean
}

export type GitLabTestResult = {
  ok: boolean
  hostUrl: string
  username: string | null
  errorCode: string | null
  errorMessage: string | null
  hintKey: string | null
}

export type SummaryCounts = {
  total: number
  completed: number
  skipped: number
  error: number
  notStarted: number
  progressPercent: number
}

export type DiagnosticReport = {
  generatedAt: string
  osPlatform: string
  language: LanguageCode
  presetSource: string
  summary: SummaryCounts
  lines: string[]
  markdownText: string
}

export type SetupSnapshot = {
  language: LanguageCode | null
  state: WizardStateV1
  probes: Record<ItemId, ProbeItemResult>
  preset: SetupPresetV1 | null
  platform: NodeJS.Platform
  workspaces: WorkspaceOption[]
  selectedWorkspaceId: string | null
  effectiveWorkspaceId: string | null
  summaryCounts: SummaryCounts
  lastScanAt: number | null
  lastNotice: string | null
}

export const GROUP_ORDER: readonly GroupId[] = [
  'ui_plugins',
  'cli_tools',
  'ai_agents',
  'bot_voice_connectors'
]

export const STEP_ORDER: readonly WizardStep[] = [
  'language',
  'source',
  'group_ui',
  'group_cli',
  'group_ai',
  'group_orca',
  'summary'
]

export const GROUP_TO_STEP: Record<GroupId, WizardStep> = {
  ui_plugins: 'group_ui',
  cli_tools: 'group_cli',
  ai_agents: 'group_ai',
  bot_voice_connectors: 'group_orca'
}

export const CATALOG_ITEMS: readonly CatalogItemDef[] = [
  // Group 1: UI & Orca Plugins
  {
    id: 'ui.vietnamese',
    groupId: 'ui_plugins',
    kind: 'orca_plugin',
    requiresAuth: false,
    hasGuide: false,
    pluginKey: 'dohaidang.vietnamese',
    presetTag: 'dohaidang.vietnamese'
  },
  {
    id: 'ui.github-theme',
    groupId: 'ui_plugins',
    kind: 'orca_plugin',
    requiresAuth: false,
    hasGuide: false,
    pluginKey: 'stablyai.orca-github-vscode-theme',
    presetTag: 'stablyai.orca-github-vscode-theme'
  },
  {
    id: 'ui.vscode-themes',
    groupId: 'ui_plugins',
    kind: 'orca_plugin',
    requiresAuth: false,
    hasGuide: false,
    pluginKey: 'stablyai.orca-vscode-default-themes',
    presetTag: 'stablyai.orca-vscode-default-themes'
  },
  {
    id: 'plugin.git-control',
    groupId: 'ui_plugins',
    kind: 'orca_plugin',
    requiresAuth: false,
    hasGuide: false,
    pluginKey: 'satangbudsai.git-control',
    presetTag: 'satangbudsai.git-control'
  },
  {
    id: 'plugin.excalidraw',
    groupId: 'ui_plugins',
    kind: 'orca_plugin',
    requiresAuth: false,
    hasGuide: false,
    pluginKey: 'stablyai.orca-excalidraw',
    presetTag: 'stablyai.orca-excalidraw'
  },
  {
    id: 'plugin.openvpn-auto',
    groupId: 'ui_plugins',
    kind: 'orca_plugin',
    requiresAuth: false,
    hasGuide: false,
    pluginKey: 'openvpn-auto',
    presetTag: 'openvpn-auto'
  },
  {
    id: 'plugin.vps-manager',
    groupId: 'ui_plugins',
    kind: 'orca_plugin',
    requiresAuth: false,
    hasGuide: false,
    pluginKey: 'vps-manager',
    presetTag: 'vps-manager'
  },
  // Group 2: CLI Tools & Git
  {
    id: 'tool.git',
    groupId: 'cli_tools',
    kind: 'cli_tool',
    requiresAuth: false,
    hasGuide: false,
    binaryNames: ['git'],
    presetTag: 'git'
  },
  {
    id: 'tool.gh',
    groupId: 'cli_tools',
    kind: 'cli_tool',
    requiresAuth: true,
    hasGuide: true,
    binaryNames: ['gh'],
    presetTag: 'gh'
  },
  {
    id: 'tool.glab',
    groupId: 'cli_tools',
    kind: 'cli_tool',
    requiresAuth: true,
    hasGuide: true,
    binaryNames: ['glab'],
    presetTag: 'glab'
  },
  {
    id: 'tool.node',
    groupId: 'cli_tools',
    kind: 'cli_tool',
    requiresAuth: false,
    hasGuide: false,
    binaryNames: ['node', 'npm'],
    presetTag: 'node'
  },
  {
    id: 'tool.python',
    groupId: 'cli_tools',
    kind: 'cli_tool',
    requiresAuth: false,
    hasGuide: false,
    binaryNames: ['python', 'python3'],
    presetTag: 'python'
  },
  // Group 3: AI Coding Assistants & Rules
  {
    id: 'ai.claude',
    groupId: 'ai_agents',
    kind: 'ai_agent',
    requiresAuth: false,
    hasGuide: true,
    binaryNames: ['claude'],
    presetTag: 'claude'
  },
  {
    id: 'ai.codex',
    groupId: 'ai_agents',
    kind: 'ai_agent',
    requiresAuth: false,
    hasGuide: true,
    binaryNames: ['codex'],
    presetTag: 'codex'
  },
  {
    id: 'ai.agy',
    groupId: 'ai_agents',
    kind: 'ai_agent',
    requiresAuth: false,
    hasGuide: true,
    binaryNames: ['agy'],
    presetTag: 'agy'
  },
  // Group 4: Bot Template, Voice & Orca Connectors
  {
    id: 'bot.gengar-soul',
    groupId: 'bot_voice_connectors',
    kind: 'bot_template',
    requiresAuth: false,
    hasGuide: true,
    presetTag: 'gengar-soul'
  },
  {
    id: 'voice.local-models',
    groupId: 'bot_voice_connectors',
    kind: 'voice_model',
    requiresAuth: false,
    hasGuide: true,
    presetTag: 'whisper-tiny+silero-vad'
  },
  {
    id: 'connector.github',
    groupId: 'bot_voice_connectors',
    kind: 'orca_connector',
    requiresAuth: true,
    hasGuide: true,
    presetTag: 'github'
  },
  {
    id: 'connector.linear',
    groupId: 'bot_voice_connectors',
    kind: 'orca_connector',
    requiresAuth: true,
    hasGuide: true,
    presetTag: 'linear'
  },
  {
    id: 'connector.slack',
    groupId: 'bot_voice_connectors',
    kind: 'orca_connector',
    requiresAuth: true,
    hasGuide: true,
    presetTag: 'slack'
  },
  {
    id: 'connector.google',
    groupId: 'bot_voice_connectors',
    kind: 'orca_connector',
    requiresAuth: true,
    hasGuide: true,
    presetTag: 'google'
  }
]

export const CATALOG_ITEM_MAP: Readonly<Record<ItemId, CatalogItemDef>> = Object.fromEntries(
  CATALOG_ITEMS.map((item) => [item.id, item])
) as Record<ItemId, CatalogItemDef>

const URL_CONTROL_OR_SHELL_RE = /[\s"'`$&|;<>()\\*?[\]{}!~]/

/**
 * Creates a fresh default WizardStateV1 snapshot without side effects.
 * Formula: Seeds all catalog items as 'not_started'/'unset' and defaults GitLab to gitlab.com.
 * Warning: Never embeds secrets; used as the canonical baseline when storage is empty or reset.
 */
export function createDefaultWizardState(now: number = Date.now()): WizardStateV1 {
  const items = {} as Record<ItemId, StoredItemState>
  for (const def of CATALOG_ITEMS) {
    items[def.id] = {
      id: def.id,
      groupId: def.groupId,
      userChoice: 'unset',
      status: 'not_started',
      preinstalled: false,
      lastErrorCode: null,
      lastErrorMessage: null,
      remediationHintKey: null,
      lastCheckedAt: null
    }
  }
  return {
    version: 1,
    currentStep: 'language',
    presetSource: 'default',
    presetName: null,
    groupDecisions: {
      ui_plugins: 'unset',
      cli_tools: 'unset',
      ai_agents: 'unset',
      bot_voice_connectors: 'unset'
    },
    items,
    gitlabConfig: {
      mode: 'gitlab.com',
      hostUrl: 'https://gitlab.com'
    },
    updatedAt: now
  }
}

/**
 * Validates and normalizes a GitLab base URL for cloud or self-hosted instances.
 * Formula: Require http(s) origin without whitespace/shell metachars/paths, strip trailing slashes.
 * Warning: Rejects non-HTTP schemes and embedded credentials to prevent command/URL injection.
 */
export function validateGitLabUrl(rawUrl: string): {
  valid: boolean
  normalizedUrl: string
  hostname: string
  errorCode: string | null
} {
  const trimmed = (rawUrl ?? '').trim()
  if (!trimmed) {
    return { valid: false, normalizedUrl: '', hostname: '', errorCode: 'gitlab_url_empty' }
  }
  if (URL_CONTROL_OR_SHELL_RE.test(trimmed)) {
    return { valid: false, normalizedUrl: '', hostname: '', errorCode: 'gitlab_url_invalid_chars' }
  }
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return { valid: false, normalizedUrl: '', hostname: '', errorCode: 'gitlab_url_malformed' }
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, normalizedUrl: '', hostname: '', errorCode: 'gitlab_url_scheme' }
  }
  if (!parsed.hostname || parsed.username || parsed.password) {
    return { valid: false, normalizedUrl: '', hostname: '', errorCode: 'gitlab_url_malformed' }
  }
  const normalizedUrl = parsed.origin
  return {
    valid: true,
    normalizedUrl,
    hostname: parsed.hostname,
    errorCode: null
  }
}

/**
 * Extracts hostname from a validated GitLab URL for glab CLI --hostname flag.
 * Formula: Parse URL.hostname when valid, fallback to gitlab.com.
 * Warning: Never returns spaces or shell characters.
 */
export function extractHostname(rawUrl: string): string {
  const res = validateGitLabUrl(rawUrl)
  return res.valid ? res.hostname : 'gitlab.com'
}

/**
 * Computes realtime summary counts and completion percentage from StoredItemState map.
 * Formula: Count each status across CATALOG_ITEMS; percent = round((completed + skipped) / total * 100).
 * Warning: Derived realtime projection; never persist derived counters to storage.
 */
export function computeSummaryCounts(items: Readonly<Record<ItemId, StoredItemState>>): SummaryCounts {
  let completed = 0
  let skipped = 0
  let error = 0
  let notStarted = 0

  for (const def of CATALOG_ITEMS) {
    const state = items[def.id]
    if (!state || state.status === 'not_started') {
      notStarted += 1
      continue
    }
    if (state.status === 'completed') completed += 1
    else if (state.status === 'skipped') skipped += 1
    else if (state.status === 'error') error += 1
  }

  const total = CATALOG_ITEMS.length
  const resolved = completed + skipped
  const progressPercent = total > 0 ? Math.round((resolved / total) * 100) : 0
  return { total, completed, skipped, error, notStarted, progressPercent }
}

export type PluginApprovalPrompt = {
  itemId: ItemId
  pluginKey: string
  name: string
  version: string
  fingerprint: string
  publisher: string
  sourceLabel: string
  grantsSummary: string[]
  targetRef: string
}

declare module 'orca' {
  interface PluginRequests {
    'setup.getSnapshot': { output: SetupSnapshot }
    'setup.setLanguage': { input: { language: LanguageCode }; output: SetupSnapshot }
    'setup.setStep': { input: { step: WizardStep }; output: SetupSnapshot }
    'setup.selectPresetSource': { input: { source: 'default' | 'imported' }; output: SetupSnapshot }
    'setup.pickAndParsePreset': {
      output: {
        cancelled: boolean
        path: string | null
        rawJson: string | null
        result: PresetParseResult | null
      }
    }
    'setup.parsePresetJson': { input: { rawJson: string }; output: PresetParseResult }
    'setup.applyImportedPreset': { input: { rawJson: string }; output: SetupSnapshot }
    'setup.getExportPresetPreview': { output: PresetExportPreview }
    'setup.scanAll': { output: SetupSnapshot }
    'setup.setGroupDecision': { input: { groupId: GroupId; choice: 'yes' | 'no' }; output: SetupSnapshot }
    'setup.setItemDecision': { input: { itemId: ItemId; choice: 'yes' | 'no' }; output: SetupSnapshot }
    'setup.installItem': {
      input: { itemId: ItemId; mode?: 'package' | 'oauth' }
      output: {
        snapshot: SetupSnapshot
        launched: boolean
        terminalId: string | null
        command: string
        message: string
      }
    }
    'setup.installOrcaPlugin': {
      input: { itemId: ItemId; approveFingerprint?: string }
      output: {
        ok: boolean
        status: 'installed' | 'approval_required' | 'error'
        snapshot: SetupSnapshot
        message: string
        approval?: PluginApprovalPrompt
      }
    }
    'setup.applyPathFix': {
      input: { itemId: ItemId }
      output: {
        snapshot: SetupSnapshot
        updated: boolean
        detail: string
        needsShellRestart: boolean
      }
    }
    'setup.verifyItem': { input: { itemId: ItemId }; output: SetupSnapshot }
    'setup.updateGitLabConfig': {
      input: { mode: 'gitlab.com' | 'self_hosted'; hostUrl?: string }
      output: SetupSnapshot
    }
    'setup.testGitLabConnection': { input: { hostUrl: string; token: string }; output: GitLabTestResult }
    'setup.loginGitLabWithToken': {
      input: { hostUrl: string; token: string }
      output: { ok: boolean; snapshot: SetupSnapshot; message: string; hintKey: string | null }
    }
    'setup.scaffoldBotSoul': {
      output: { snapshot: SetupSnapshot; created: boolean; path: string; reason: string }
    }
    'setup.markErrorAndSkip': {
      input: { itemId: ItemId; errorCode: string; errorMessage: string; remediationHintKey?: string | null }
      output: SetupSnapshot
    }
    'setup.buildDiagnosticReport': { output: DiagnosticReport }
    'setup.selectWorkspace': { input: { workspaceId: string | null }; output: SetupSnapshot }
    'setup.resetProgress': { output: SetupSnapshot }
  }

  interface PluginPanelEvents {
    'setup.snapshot': SetupSnapshot
  }
}

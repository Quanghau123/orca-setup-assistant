import { itemTitle, t } from './i18n'
import {
  CATALOG_ITEMS,
  type DiagnosticReport,
  type LanguageCode,
  type SetupSnapshot
} from './protocol'

const SECRET_PATTERNS: readonly RegExp[] = [
  /glpat-[A-Za-z0-9_-]{8,}/g,
  /gh[pousr]_[A-Za-z0-9]{12,}/g,
  /github_pat_[A-Za-z0-9_]{16,}/g,
  /sk-[A-Za-z0-9_-]{12,}/g,
  /xox[baprs]-[A-Za-z0-9-]{10,}/g,
  /Bearer\s+[A-Za-z0-9._~+/-]{8,}/gi,
  /([?&](?:token|private_token|access_token|api_key|secret|password)=)[^&\s"']+/gi,
  /\b(PRIVATE-TOKEN|Authorization)\s*[:=]\s*[^\s"']+/gi,
  /\b(private_token|access_token|password|passwd|secret|api_key)\s*[=:]\s*[^\s&"']+/gi
]

const USER_HOME_WIN_RE = /([A-Za-z]:\\Users\\)([^\\/:*?"<>|\r\n]+)/gi
const USER_HOME_MAC_RE = /(\/Users\/)([^/\s]+)/g
const USER_HOME_LINUX_RE = /(\/home\/)([^/\s]+)/g

/**
 * Redacts tokens, bearer headers, query params, and credential assignments from text.
 * Formula: Apply ordered secret regex patterns replacing captured credentials with [REDACTED].
 * Warning: Pure function; always run before persisting errors or exporting diagnostic reports.
 */
export function scrubSecrets(text: string): string {
  if (!text) return ''
  let cleaned = text
  for (const pattern of SECRET_PATTERNS) {
    cleaned = cleaned.replace(pattern, (match, group1) => {
      if (typeof group1 === 'string' && match.startsWith(group1)) {
        return `${group1}[REDACTED]`
      }
      return '[REDACTED]'
    })
  }
  return cleaned
}

/**
 * Replaces local OS usernames inside Windows, macOS, and Linux home paths with <user>.
 * Formula: Normalize C:\Users\<name>, /Users/<name>, and /home/<name> segments.
 * Warning: Pure function; prevents leaking personal account names in presets or diagnostics.
 */
export function maskUserHomePath(text: string): string {
  if (!text) return ''
  return text
    .replace(USER_HOME_WIN_RE, '$1<user>')
    .replace(USER_HOME_MAC_RE, '$1<user>')
    .replace(USER_HOME_LINUX_RE, '$1<user>')
}

/**
 * Scrubs and compacts command stderr or error messages for safe UI/storage display.
 * Formula: Scrub secrets -> mask home paths -> keep first maxLines non-empty lines -> cap 300 chars.
 * Warning: Returns null when input is empty or whitespace-only.
 */
export function compactDiagnosticError(
  raw: string | null | undefined,
  maxLines: number = 3
): string | null {
  if (typeof raw !== 'string') return null
  const sanitized = maskUserHomePath(scrubSecrets(raw))
  const lines = sanitized
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, maxLines)
  if (lines.length === 0) return null
  const joined = lines.join(' | ')
  return joined.length > 300 ? `${joined.slice(0, 297)}...` : joined
}

/**
 * Builds a secret-scrubbed Markdown diagnostic report for remote troubleshooting.
 * Formula: Project summary counters + sanitized per-item status/error lines into DiagnosticReport.
 * Warning: Guaranteed free of tokens, passwords, and personal OS usernames.
 */
export function sanitizeDiagnosticReport(
  snapshot: SetupSnapshot,
  lang: LanguageCode,
  generatedAt: string = new Date().toISOString()
): DiagnosticReport {
  const counts = snapshot.summaryCounts
  const lines: string[] = []

  for (const def of CATALOG_ITEMS) {
    const item = snapshot.state.items[def.id]
    const probe = snapshot.probes[def.id]
    const title = itemTitle(lang, def.id)
    const statusLabel = item ? t(lang, `status.${item.status}`) : t(lang, 'status.not_started')
    const versionPart = probe?.detectedVersion ? ` (${scrubSecrets(probe.detectedVersion)})` : ''
    const prePart = item?.preinstalled ? ` [${t(lang, 'status.preinstalled')}]` : ''
    const errPart = item?.lastErrorMessage
      ? ` — ${compactDiagnosticError(item.lastErrorMessage, 2) ?? ''}`
      : ''
    const pathPart =
      probe && probe.detectedPresent && !probe.pathReady
        ? ` [${t(lang, 'badge.pathNeeded')}]`
        : ''
    const authPart =
      probe && probe.detectedPresent && def.requiresAuth && !probe.authReady
        ? ` [${t(lang, 'badge.authNeeded')}]`
        : ''
    lines.push(`- **${title}**${versionPart}: ${statusLabel}${prePart}${pathPart}${authPart}${errPart}`)
  }

  const gitlabHost = scrubSecrets(snapshot.state.gitlabConfig.hostUrl)
  const mdLines = [
    `# ${t(lang, 'diagSectionTitle')}`,
    '',
    `- **Generated:** ${generatedAt}`,
    `- **OS Platform:** ${snapshot.platform}`,
    `- **Language:** ${lang}`,
    `- **Preset Source:** ${snapshot.state.presetName ?? snapshot.state.presetSource}`,
    `- **GitLab Target:** ${snapshot.state.gitlabConfig.mode} (${gitlabHost})`,
    `- **Summary:** ${counts.completed}/${counts.total} ${t(lang, 'summaryStatCompleted')}, ${counts.skipped} ${t(lang, 'summaryStatSkipped')}, ${counts.error} ${t(lang, 'summaryStatError')}, ${counts.notStarted} ${t(lang, 'summaryStatNotStarted')}`,
    '',
    '## Items',
    ...lines
  ]

  return {
    generatedAt,
    osPlatform: snapshot.platform,
    language: lang,
    presetSource: snapshot.state.presetName ?? snapshot.state.presetSource,
    summary: counts,
    lines,
    markdownText: maskUserHomePath(scrubSecrets(mdLines.join('\n')))
  }
}

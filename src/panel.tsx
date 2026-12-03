import {
  Badge,
  Box,
  Button,
  Callout,
  Heading,
  Progress,
  Row,
  Select,
  Spinner,
  Stack,
  Text,
  plugin,
  read,
  set,
  type PanelContext
} from 'orca'
import { stepLabel, t } from './i18n'
import {
  applySnapshotToAtoms,
  bannerNoticeAtom,
  busyAtom,
  confirmLanguageSelection,
  ephemeralGitLabTokenAtom,
  getAdjacentStep,
  loadInitialSnapshot,
  navigateToStep,
  scanAllAction,
  selectWorkspaceAction,
  snapshotAtom
} from './panel-state'
import { renderSummaryStep } from './panel-summary'
import {
  renderGroupStep,
  renderLanguageGateStep,
  renderSourceStep
} from './panel-wizard'
import {
  CATALOG_ITEMS,
  STEP_ORDER,
  type GroupId,
  type LanguageCode,
  type SetupSnapshot,
  type WizardStep
} from './protocol'

const STEP_GROUP_MAP: Partial<Record<WizardStep, GroupId>> = {
  group_ui: 'ui_plugins',
  group_cli: 'cli_tools',
  group_ai: 'ai_agents',
  group_orca: 'bot_voice_connectors'
}

function resolveStepBadgeTone(
  step: WizardStep,
  snapshot: SetupSnapshot,
  isCurrent: boolean
): 'accent' | 'success' | 'danger' | 'neutral' {
  if (isCurrent) return 'accent'
  if (step === 'language') return snapshot.language ? 'success' : 'neutral'
  if (step === 'summary') {
    if (snapshot.summaryCounts.error > 0) return 'danger'
    return snapshot.summaryCounts.completed === snapshot.summaryCounts.total ? 'success' : 'neutral'
  }
  const groupId = STEP_GROUP_MAP[step]
  if (!groupId) return 'neutral'
  const items = CATALOG_ITEMS.filter((i) => i.groupId === groupId).map((i) => snapshot.state.items[i.id])
  if (items.some((it) => it.status === 'error')) return 'danger'
  if (items.length > 0 && items.every((it) => it.status === 'completed')) return 'success'
  return 'neutral'
}

/**
 * Initializes the Setup Assistant panel lifecycle and subscribes to worker snapshots.
 * Formula: Load initial snapshot once -> subscribe to setup.snapshot -> wipe ephemeral token on dispose.
 * Warning: Never leaves sensitive input in memory after panel unmount.
 */
export function setup(ctx: PanelContext): void {
  ctx.subscriptions.push(
    plugin.on('setup.snapshot', (snap) => {
      applySnapshotToAtoms(snap)
    })
  )
  ctx.subscriptions.push({
    dispose: () => {
      set(ephemeralGitLabTokenAtom, '')
    }
  })
  void loadInitialSnapshot()
}

function renderStepContent(
  step: WizardStep,
  snapshot: SetupSnapshot,
  lang: LanguageCode
) {
  if (step === 'language') return renderLanguageGateStep(snapshot)
  if (step === 'source') return renderSourceStep(snapshot, lang)
  if (step === 'group_ui') return renderGroupStep(snapshot, 'ui_plugins', lang)
  if (step === 'group_cli') return renderGroupStep(snapshot, 'cli_tools', lang)
  if (step === 'group_ai') return renderGroupStep(snapshot, 'ai_agents', lang)
  if (step === 'group_orca') return renderGroupStep(snapshot, 'bot_voice_connectors', lang)
  return renderSummaryStep(snapshot, lang)
}

/**
 * Root declarative Orca panel component for Setup Assistant.
 * Formula: Render header (language toggle, scan, workspace picker, progress) + step Tabs.
 * Warning: Locks all post-language tabs until snapshot.language is explicitly chosen (BR-01).
 */
export default function SetupAssistantPanel() {
  const snapshot = read(snapshotAtom)
  const busy = read(busyAtom)
  const banner = read(bannerNoticeAtom)

  if (!snapshot) {
    return (
      <Stack gap="md">
        <Heading>Setup Assistant</Heading>
        <Spinner label="Loading environment status..." />
      </Stack>
    )
  }

  const activeLang: LanguageCode = snapshot.language ?? 'en'
  const languageLocked = snapshot.language === null
  const workspaceOptions = [
    { value: '__auto__', label: t(activeLang, 'workspaceAuto') },
    ...snapshot.workspaces.map((ws) => ({ value: ws.id, label: `${ws.name} (${ws.kind})` }))
  ]

  const activeStep: WizardStep = languageLocked ? 'language' : snapshot.state.currentStep
  const activeStepIdx = STEP_ORDER.indexOf(activeStep)
  const prevStep = !languageLocked ? getAdjacentStep(activeStep, -1) : null
  const nextStep = !languageLocked ? getAdjacentStep(activeStep, 1) : null

  return (
    <Stack gap="md">
      <Box direction="column" gap="sm" padding="sm" border radius="md" background="card">
        <Row justify="between" align="center" wrap>
          <Stack gap="xs">
            <Row gap="xs" align="center" wrap>
              <Heading level={2}>{t(activeLang, 'appTitle')}</Heading>
              <Badge tone="accent">{snapshot.platform}</Badge>
              <Badge tone="neutral">
                {snapshot.summaryCounts.completed}/{snapshot.summaryCounts.total}
              </Badge>
            </Row>
            <Text size="xs" muted>
              {t(activeLang, 'appSubtitle')}
            </Text>
          </Stack>

          <Row gap="xs" align="center" wrap>
            {!languageLocked ? (
              <Row gap="xs">
                <Button
                  size="xs"
                  variant={activeLang === 'vi' ? 'solid' : 'outline'}
                  tone={activeLang === 'vi' ? 'accent' : 'neutral'}
                  disabled={busy}
                  onPress={() => confirmLanguageSelection('vi')}
                >
                  {t(activeLang, 'langSwitchVi')}
                </Button>
                <Button
                  size="xs"
                  variant={activeLang === 'en' ? 'solid' : 'outline'}
                  tone={activeLang === 'en' ? 'accent' : 'neutral'}
                  disabled={busy}
                  onPress={() => confirmLanguageSelection('en')}
                >
                  {t(activeLang, 'langSwitchEn')}
                </Button>
              </Row>
            ) : null}
            <Button
              size="xs"
              variant="outline"
              icon="refresh"
              disabled={busy}
              onPress={scanAllAction}
            >
              {busy ? t(activeLang, 'btnScanning') : t(activeLang, 'btnScanAll')}
            </Button>
          </Row>
        </Row>

        <Progress
          label={`${t(activeLang, 'progressLabel')} (${snapshot.summaryCounts.progressPercent}%)`}
          value={snapshot.summaryCounts.progressPercent}
        />

        {!languageLocked && snapshot.workspaces.length > 0 ? (
          <Select
            label={t(activeLang, 'workspaceTargetLabel')}
            value={snapshot.selectedWorkspaceId ?? '__auto__'}
            options={workspaceOptions}
            disabled={busy}
            onChange={(val) => selectWorkspaceAction(val === '__auto__' ? null : val)}
          />
        ) : null}
      </Box>

      {banner ? (
        <Callout tone={banner.tone}>
          <Row justify="between" align="center">
            <Text size="sm">{banner.text}</Text>
            <Button size="xs" variant="ghost" icon="close" onPress={() => set(bannerNoticeAtom, null)} />
          </Row>
        </Callout>
      ) : null}

      <Box direction="column" gap="xs" padding="sm" border radius="md" background="muted">
        <Row gap="xs" wrap>
          {STEP_ORDER.map((step) => {
            const isCurrent = activeStep === step
            const tone = resolveStepBadgeTone(step, snapshot, isCurrent)
            return (
              <Button
                key={step}
                size="xs"
                variant={isCurrent ? 'solid' : 'outline'}
                tone={tone}
                disabled={busy || (languageLocked && step !== 'language')}
                onPress={() => void navigateToStep(step)}
              >
                {stepLabel(activeLang, step)}
              </Button>
            )
          })}
        </Row>
        {!languageLocked ? (
          <Row justify="between" align="center" gap="xs" wrap>
            <Text size="xs" muted>
              {`${activeStepIdx + 1}/${STEP_ORDER.length} · ${stepLabel(activeLang, activeStep)}`}
            </Text>
            <Row gap="xs">
              <Button
                size="xs"
                variant="outline"
                disabled={busy || !prevStep}
                onPress={() => prevStep && void navigateToStep(prevStep)}
              >
                {`← ${t(activeLang, 'btnBack')}`}
              </Button>
              <Button
                size="xs"
                variant="outline"
                disabled={busy || !nextStep}
                onPress={() => nextStep && void navigateToStep(nextStep)}
              >
                {`${t(activeLang, 'btnNext')} →`}
              </Button>
            </Row>
          </Row>
        ) : null}
      </Box>

      {renderStepContent(activeStep, snapshot, activeLang)}
    </Stack>
  )
}

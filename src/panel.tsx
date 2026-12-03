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
  Tab,
  Tabs,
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
import { STEP_ORDER, type LanguageCode, type SetupSnapshot, type WizardStep } from './protocol'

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

      <Tabs
        label={t(activeLang, 'appTitle')}
        value={languageLocked ? 'language' : snapshot.state.currentStep}
        onChange={(nextStep) => void navigateToStep(nextStep as WizardStep)}
      >
        {STEP_ORDER.map((step) => (
          <Tab
            key={step}
            value={step}
            label={stepLabel(activeLang, step)}
            disabled={languageLocked && step !== 'language'}
          >
            {renderStepContent(step, snapshot, activeLang)}
          </Tab>
        ))}
      </Tabs>
    </Stack>
  )
}

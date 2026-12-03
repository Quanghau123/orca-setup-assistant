import {
  Badge,
  Box,
  Button,
  Callout,
  Card,
  CodeView,
  KeyValue,
  Row,
  Separator,
  Stack,
  Text,
  read
} from 'orca'
import { groupTitle, itemTitle, t } from './i18n'
import {
  busyAtom,
  diagnosticReportAtom,
  getAdjacentStep,
  navigateToStep,
  refreshDiagnosticReportAction,
  resetProgressAction,
  saveDiagnosticReportAction,
  setItemDecisionAction
} from './panel-state'
import {
  CATALOG_ITEMS,
  GROUP_ORDER,
  GROUP_TO_STEP,
  type ItemId,
  type ItemStatus,
  type LanguageCode,
  type SetupSnapshot
} from './protocol'

function statusTone(status: ItemStatus): 'success' | 'neutral' | 'danger' | 'accent' {
  if (status === 'completed') return 'success'
  if (status === 'error') return 'danger'
  if (status === 'skipped') return 'neutral'
  return 'accent'
}

async function jumpToItemSetup(itemId: ItemId, status: ItemStatus, step: SetupSnapshot['state']['currentStep']): Promise<void> {
  if (status === 'skipped') {
    await setItemDecisionAction(itemId, 'yes')
  }
  await navigateToStep(step)
}

/**
 * Renders the Summary & Sanitized Diagnostic Report step (Feature 5, BR-10, BR-11).
 * Formula: Display 4-stat overview -> per-group item status + jump-to-fix -> scrubbed diagnostic export.
 * Warning: Export calls files.saveAs directly inside button press with pre-scrubbed Markdown.
 */
export function renderSummaryStep(snapshot: SetupSnapshot, lang: LanguageCode) {
  const busy = read(busyAtom)
  const counts = snapshot.summaryCounts
  const report = read(diagnosticReportAtom)
  const prevStep = getAdjacentStep('summary', -1)

  return (
    <Stack gap="md">
      <Card title={t(lang, 'summaryTitle')} description={t(lang, 'summaryDesc')}>
        <KeyValue
          label={t(lang, 'summaryTitle')}
          items={[
            { label: t(lang, 'summaryStatCompleted'), value: `${counts.completed}/${counts.total}`, tone: 'success' },
            { label: t(lang, 'summaryStatSkipped'), value: counts.skipped, tone: 'neutral' },
            { label: t(lang, 'summaryStatError'), value: counts.error, tone: counts.error > 0 ? 'danger' : 'neutral' },
            { label: t(lang, 'summaryStatNotStarted'), value: counts.notStarted, tone: 'accent' }
          ]}
        />
      </Card>

      {GROUP_ORDER.map((groupId) => {
        const items = CATALOG_ITEMS.filter((i) => i.groupId === groupId)
        const targetStep = GROUP_TO_STEP[groupId]
        return (
          <Card key={groupId} title={groupTitle(lang, groupId)}>
            <Stack gap="xs">
              {items.map((def) => {
                const state = snapshot.state.items[def.id]
                const needsAttention = state.status !== 'completed'
                return (
                  <Box key={def.id} direction="column" gap="xs" padding="xs" border radius="sm" background="card">
                    <Row justify="between" align="center" wrap>
                      <Row gap="xs" align="center" wrap>
                        <Text weight="medium">{itemTitle(lang, def.id)}</Text>
                        <Badge tone={statusTone(state.status)}>
                          {t(lang, `status.${state.status}`)}
                        </Badge>
                        {state.preinstalled ? (
                          <Badge tone="success">{t(lang, 'status.preinstalled')}</Badge>
                        ) : null}
                      </Row>
                      {needsAttention ? (
                        <Button
                          size="xs"
                          variant="outline"
                          disabled={busy}
                          onPress={() => jumpToItemSetup(def.id, state.status, targetStep)}
                        >
                          {t(lang, 'btnFixOrSetup')}
                        </Button>
                      ) : null}
                    </Row>
                    {state.status === 'error' && state.lastErrorMessage ? (
                      <Callout tone="danger">{state.lastErrorMessage}</Callout>
                    ) : null}
                  </Box>
                )
              })}
            </Stack>
          </Card>
        )
      })}

      <Card title={t(lang, 'diagSectionTitle')} description={t(lang, 'diagSectionDesc')}>
        <Stack gap="sm">
          <Row gap="sm" wrap>
            <Button
              variant="outline"
              icon="refresh"
              disabled={busy}
              onPress={refreshDiagnosticReportAction}
            >
              {t(lang, 'btnVerifyNow')}
            </Button>
            <Button
              variant="solid"
              tone="accent"
              icon="download"
              onPress={() => saveDiagnosticReportAction(lang)}
            >
              {t(lang, 'diagExportBtn')}
            </Button>
          </Row>
          {report ? (
            <CodeView
              code={report.markdownText}
              language="markdown"
              label={t(lang, 'diagSectionTitle')}
              maxHeight="sm"
            />
          ) : null}
        </Stack>
      </Card>

      <Separator />
      <Row justify="between" wrap>
        <Row gap="sm">
          {prevStep ? (
            <Button variant="outline" disabled={busy} onPress={() => navigateToStep(prevStep)}>
              {t(lang, 'btnBack')}
            </Button>
          ) : null}
          <Button variant="ghost" tone="danger" disabled={busy} onPress={resetProgressAction}>
            {t(lang, 'btnResetProgress')}
          </Button>
        </Row>
      </Row>
    </Stack>
  )
}

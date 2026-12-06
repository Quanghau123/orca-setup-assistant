import {
  Badge,
  Box,
  Button,
  Callout,
  Card,
  Code,
  Collapsible,
  Field,
  Heading,
  Input,
  RadioGroup,
  Row,
  Separator,
  Stack,
  Text,
  Textarea,
  read,
  set
} from 'orca'
import { groupTitle, itemTitle, t, type I18nKey } from './i18n'
import {
  applyImportedPresetAction,
  applyPathFixAction,
  busyAtom,
  chooseYesAndInstallItemAction,
  confirmLanguageSelection,
  ephemeralGitLabTokenAtom,
  exportPreviewAtom,
  getAdjacentStep,
  gitlabTestResultAtom,
  gitlabUrlDraftAtom,
  importJsonAtom,
  importParseResultAtom,
  installItemAction,
  installOrcaPluginAction,
  loadExportPreviewAction,
  loginGitLabWithTokenAction,
  markErrorAndSkipAction,
  navigateToStep,
  parsePresetTextAction,
  pendingLangAtom,
  pickPresetFileAction,
  pluginApprovalAtom,
  savePresetExportAction,
  scaffoldBotSoulAction,
  selectPresetSourceAction,
  setGroupDecisionAction,
  setItemDecisionAction,
  testGitLabConnectionAction,
  updateGitLabModeAction,
  verifyItemAction
} from './panel-state'
import {
  CATALOG_ITEMS,
  validateGitLabUrl,
  type CatalogItemDef,
  type GroupId,
  type ItemId,
  type LanguageCode,
  type ProbeItemResult,
  type SetupSnapshot,
  type StoredItemState
} from './protocol'

function statusTone(item: StoredItemState): 'success' | 'neutral' | 'danger' | 'accent' {
  if (item.status === 'completed') return 'success'
  if (item.status === 'error') return 'danger'
  if (item.status === 'skipped') return 'neutral'
  return 'accent'
}

function renderStepFooter(
  lang: LanguageCode,
  snapshot: SetupSnapshot,
  busy: boolean
) {
  const prev = getAdjacentStep(snapshot.state.currentStep, -1)
  const next = getAdjacentStep(snapshot.state.currentStep, 1)
  return (
    <Row justify="between" gap="sm">
      {prev ? (
        <Button variant="outline" disabled={busy} onPress={() => navigateToStep(prev)}>
          {t(lang, 'btnBack')}
        </Button>
      ) : (
        <Box />
      )}
      {next ? (
        <Button variant="solid" tone="accent" disabled={busy} onPress={() => navigateToStep(next)}>
          {t(lang, 'btnNext')}
        </Button>
      ) : null}
    </Row>
  )
}

/**
 * Renders Step 0 Language Gate blocking continuation until VI or EN is selected (BR-01).
 * Formula: RadioGroup binds pendingLangAtom; Continue stays disabled while pendingLang === null.
 * Warning: Never allows bypassing language selection on initial launch.
 */
export function renderLanguageGateStep(snapshot: SetupSnapshot) {
  const pending = read(pendingLangAtom) ?? snapshot.language
  const previewLang: LanguageCode = pending ?? 'en'
  const busy = read(busyAtom)

  return (
    <Stack gap="md">
      <Card
        title={t(previewLang, 'langGateTitle')}
        description={t(previewLang, 'langGateDesc')}
      >
        <Stack gap="md">
          <RadioGroup
            label={t(previewLang, 'langGateTitle')}
            labelHidden
            value={pending ?? undefined}
            options={[
              {
                value: 'vi',
                label: t(previewLang, 'langSwitchVi'),
                description: t(previewLang, 'langOptionViDesc')
              },
              {
                value: 'en',
                label: t(previewLang, 'langSwitchEn'),
                description: t(previewLang, 'langOptionEnDesc')
              }
            ]}
            onChange={(val) => set(pendingLangAtom, val === 'vi' ? 'vi' : 'en')}
          />
          {!pending ? (
            <Callout tone="warning" icon="warning">
              {t(previewLang, 'langGateRequiredNote')}
            </Callout>
          ) : null}
          <Row justify="end">
            <Button
              variant="solid"
              tone="accent"
              disabled={!pending || busy}
              onPress={() => {
                if (pending) return confirmLanguageSelection(pending)
              }}
            >
              {t(previewLang, 'btnNext')}
            </Button>
          </Row>
        </Stack>
      </Card>
    </Stack>
  )
}

/**
 * Renders Step 1 Preset Source & 2-Column Clean Preset Export/Import (Feature 1, BR-04).
 * Formula: RadioGroup switches Default vs Imported; Collapsible renders Whitelist vs Excluded table.
 * Warning: Export action calls files.saveAs directly on press with preloaded preview.
 */
export function renderSourceStep(snapshot: SetupSnapshot, lang: LanguageCode) {
  const busy = read(busyAtom)
  const importJson = read(importJsonAtom)
  const parseRes = read(importParseResultAtom)
  const exportPreview = read(exportPreviewAtom)

  return (
    <Stack gap="md">
      <Card title={t(lang, 'sourceTitle')} description={t(lang, 'sourceDesc')}>
        <Stack gap="md">
          <RadioGroup
            label={t(lang, 'sourceTitle')}
            labelHidden
            value={snapshot.state.presetSource}
            options={[
              {
                value: 'default',
                label: t(lang, 'sourceDefaultLabel'),
                description: t(lang, 'sourceDefaultDesc')
              },
              {
                value: 'imported',
                label: t(lang, 'sourceImportedLabel'),
                description: t(lang, 'sourceImportedDesc')
              }
            ]}
            onChange={(val) =>
              selectPresetSourceAction(val === 'imported' ? 'imported' : 'default')
            }
          />

          {snapshot.state.presetSource === 'imported' ? (
            <Box direction="column" gap="sm" padding="sm" border radius="md" background="muted">
              <Row gap="sm" wrap>
                <Button
                  variant="outline"
                  icon="upload"
                  disabled={busy}
                  onPress={pickPresetFileAction}
                >
                  {t(lang, 'importPickFileBtn')}
                </Button>
                <Button
                  variant="solid"
                  tone="accent"
                  disabled={busy || !parseRes?.valid}
                  onPress={applyImportedPresetAction}
                >
                  {t(lang, 'importApplyBtn')}
                </Button>
              </Row>
              <Field label={t(lang, 'importPasteLabel')} error={parseRes && !parseRes.valid ? (parseRes.error ?? undefined) : undefined}>
                <Textarea
                  label={t(lang, 'importPasteLabel')}
                  labelHidden
                  rows={5}
                  value={importJson}
                  placeholder={t(lang, 'importPastePlaceholder')}
                  invalid={Boolean(parseRes && !parseRes.valid)}
                  onChange={(v) => void parsePresetTextAction(v)}
                />
              </Field>
              {parseRes?.valid && parseRes.preset ? (
                <Callout tone="success" icon="check">
                  {parseRes.preset.name} ({parseRes.preset.uiPlugins.length} UI /{' '}
                  {parseRes.preset.cliTools.length} CLI / {parseRes.preset.aiAgents.length} AI)
                </Callout>
              ) : null}
            </Box>
          ) : null}
        </Stack>
      </Card>

      <Collapsible
        title={t(lang, 'exportSectionTitle')}
        description={t(lang, 'exportSectionDesc')}
        onChange={(open) => {
          if (open && !read(exportPreviewAtom)) {
            void loadExportPreviewAction()
          }
        }}
      >
        <Stack gap="sm">
          {!exportPreview ? (
            <Button variant="outline" size="sm" disabled={busy} onPress={loadExportPreviewAction}>
              {t(lang, 'btnVerifyNow')}
            </Button>
          ) : (
            <Stack gap="sm">
              <Box columns={2} gap="sm">
                <Box direction="column" gap="xs" padding="sm" border="success" radius="md" background="card">
                  <Text weight="semibold" tone="success">
                    {t(lang, 'exportColIncluded')}
                  </Text>
                  {exportPreview.includedSections.map((sec) => (
                    <Text key={sec.key} size="xs">
                      • {t(lang, `preset.sec.${sec.key}` as I18nKey)}: {sec.items.length > 0 ? sec.items.join(', ') : '—'}
                    </Text>
                  ))}
                </Box>
                <Box direction="column" gap="xs" padding="sm" border="warning" radius="md" background="card">
                  <Text weight="semibold" tone="warning">
                    {t(lang, 'exportColExcluded')}
                  </Text>
                  {exportPreview.excludedCategories.map((cat) => (
                    <Text key={cat} size="xs">
                      ✕ {cat}
                    </Text>
                  ))}
                </Box>
              </Box>
              <Row justify="end">
                <Button
                  variant="solid"
                  tone="accent"
                  icon="download"
                  onPress={() => savePresetExportAction(lang)}
                >
                  {t(lang, 'exportBtnSave')}
                </Button>
              </Row>
            </Stack>
          )}
        </Stack>
      </Collapsible>

      {renderStepFooter(lang, snapshot, busy)}
    </Stack>
  )
}

function renderGitLabSection(
  snapshot: SetupSnapshot,
  item: StoredItemState,
  probe: ProbeItemResult | undefined,
  lang: LanguageCode,
  busy: boolean
) {
  const mode = snapshot.state.gitlabConfig.mode
  const draftUrl = read(gitlabUrlDraftAtom)
  const token = read(ephemeralGitLabTokenAtom)
  const testRes = read(gitlabTestResultAtom)
  const urlValidation =
    mode === 'self_hosted' ? validateGitLabUrl(draftUrl) : { valid: true, errorCode: null }
  const urlErrText =
    !urlValidation.valid && urlValidation.errorCode
      ? t(lang, `err.${urlValidation.errorCode}` as I18nKey)
      : undefined

  return (
    <Box direction="column" gap="sm" padding="sm" border radius="md" background="muted">
      <Text weight="semibold">{t(lang, 'gitlabSectionTitle')}</Text>
      <RadioGroup
        label={t(lang, 'gitlabModeLabel')}
        orientation="horizontal"
        value={mode}
        options={[
          { value: 'gitlab.com', label: t(lang, 'gitlabModeCloud') },
          { value: 'self_hosted', label: t(lang, 'gitlabModeSelfHosted') }
        ]}
        onChange={(val) =>
          updateGitLabModeAction(
            val === 'self_hosted' ? 'self_hosted' : 'gitlab.com',
            val === 'self_hosted' ? draftUrl : 'https://gitlab.com'
          )
        }
      />

      {mode === 'self_hosted' ? (
        <Field
          label={t(lang, 'gitlabUrlLabel')}
          description={t(lang, 'gitlabUrlGuide')}
          error={urlErrText}
        >
          <Input
            label={t(lang, 'gitlabUrlLabel')}
            labelHidden
            value={draftUrl}
            placeholder={t(lang, 'gitlabUrlPlaceholder')}
            invalid={!urlValidation.valid}
            onChange={(val) => set(gitlabUrlDraftAtom, val)}
          />
        </Field>
      ) : null}

      <Field label={t(lang, 'gitlabTokenLabel')} description={t(lang, 'gitlabTokenGuide')}>
        <Input
          label={t(lang, 'gitlabTokenLabel')}
          labelHidden
          type="password"
          value={token}
          placeholder={t(lang, 'gitlabTokenPlaceholder')}
          onChange={(val) => set(ephemeralGitLabTokenAtom, val)}
        />
      </Field>

      <Row gap="xs" wrap>
        {!probe?.detectedPresent ? (
          <Button
            variant="solid"
            tone="accent"
            icon="terminal"
            disabled={busy}
            onPress={() => installItemAction('tool.glab', 'package')}
          >
            {t(lang, 'btnInstallInTerminal')}
          </Button>
        ) : null}
        {probe?.detectedPresent && !probe.pathReady ? (
          <Button
            variant="outline"
            icon="wrench"
            disabled={busy}
            onPress={() => applyPathFixAction('tool.glab')}
          >
            {t(lang, 'btnFixPath')}
          </Button>
        ) : null}
        <Button
          variant="outline"
          icon="plug"
          disabled={busy || (mode === 'self_hosted' && !urlValidation.valid)}
          onPress={testGitLabConnectionAction}
        >
          {t(lang, 'gitlabBtnTestConnection')}
        </Button>
        <Button
          variant="solid"
          tone="accent"
          icon="check"
          disabled={busy || (mode === 'self_hosted' && !urlValidation.valid) || !token.trim()}
          onPress={loginGitLabWithTokenAction}
        >
          {t(lang, 'gitlabBtnLoginStdin')}
        </Button>
        <Button
          variant="outline"
          icon="terminal"
          disabled={busy || (mode === 'self_hosted' && !urlValidation.valid)}
          onPress={() => installItemAction('tool.glab', 'oauth')}
        >
          {t(lang, 'btnOAuthInTerminal')}
        </Button>
        <Button
          variant="ghost"
          icon="refresh"
          disabled={busy}
          onPress={() => verifyItemAction('tool.glab')}
        >
          {t(lang, 'btnVerifyNow')}
        </Button>
      </Row>

      {testRes ? (
        <Callout tone={testRes.ok ? 'success' : 'danger'}>
          {testRes.ok
            ? t(lang, 'gitlabTestOk', { host: testRes.hostUrl, user: testRes.username ?? '' })
            : testRes.errorMessage}
        </Callout>
      ) : null}

      {item.status === 'error' ? (
        <Callout tone="danger" title={t(lang, 'status.error')}>
          <Stack gap="xs">
            <Text size="sm">{item.lastErrorMessage ?? t(lang, 'err.verify_incomplete')}</Text>
            {item.remediationHintKey ? (
              <Text size="xs" muted>
                {t(lang, item.remediationHintKey as I18nKey)}
              </Text>
            ) : null}
            <Row gap="xs">
              <Button size="xs" variant="outline" disabled={busy} onPress={() => verifyItemAction('tool.glab')}>
                {t(lang, 'btnRetry')}
              </Button>
              <Button size="xs" variant="ghost" disabled={busy} onPress={() => markErrorAndSkipAction('tool.glab')}>
                {t(lang, 'btnSkipForNow')}
              </Button>
            </Row>
          </Stack>
        </Callout>
      ) : null}
    </Box>
  )
}

function renderCatalogItemCard(
  def: CatalogItemDef,
  snapshot: SetupSnapshot,
  lang: LanguageCode,
  busy: boolean
) {
  const item = snapshot.state.items[def.id]
  const probe = snapshot.probes[def.id]
  const isSkipped = item.status === 'skipped' || item.userChoice === 'no'
  const approval = read(pluginApprovalAtom)
  const pendingApproval = approval?.itemId === def.id ? approval : null

  return (
    <Box key={def.id} direction="column" gap="xs" padding="sm" border radius="md" background="card">
      <Row justify="between" align="center" wrap>
        <Stack gap="xs">
          <Row gap="xs" align="center" wrap>
            <Text weight="semibold">{itemTitle(lang, def.id)}</Text>
            <Badge tone={statusTone(item)}>{t(lang, `status.${item.status}`)}</Badge>
            {item.preinstalled ? <Badge tone="success">{t(lang, 'status.preinstalled')}</Badge> : null}
            {probe?.detectedPresent && !probe.pathReady ? (
              <Badge tone="warning">{t(lang, 'badge.pathNeeded')}</Badge>
            ) : null}
            {probe?.detectedPresent && def.requiresAuth && !probe.authReady ? (
              <Badge tone="warning">{t(lang, 'badge.authNeeded')}</Badge>
            ) : null}
            {probe?.needsShellRestart ? (
              <Badge tone="warning">{t(lang, 'badge.shellRestart')}</Badge>
            ) : null}
          </Row>
          <Text size="xs" muted>
            {t(lang, `item.${def.id}.desc` as I18nKey)}
            {probe?.detectedVersion ? ` — ${probe.detectedVersion}` : ''}
          </Text>
        </Stack>

        <Row gap="xs">
          <Button
            size="xs"
            variant={item.userChoice === 'yes' ? 'solid' : 'outline'}
            tone={item.userChoice === 'yes' ? 'accent' : 'neutral'}
            disabled={busy}
            onPress={() => chooseYesAndInstallItemAction(def)}
          >
            {t(lang, 'itemChoiceYes')}
          </Button>
          <Button
            size="xs"
            variant={isSkipped ? 'solid' : 'outline'}
            tone="neutral"
            disabled={busy}
            onPress={() => setItemDecisionAction(def.id, 'no')}
          >
            {t(lang, 'itemChoiceNo')}
          </Button>
        </Row>
      </Row>

      {!isSkipped ? (
        <Stack gap="xs">
          {def.hasGuide && def.id !== 'tool.glab' ? (
            <Text size="xs">{t(lang, `guide.${def.id}` as I18nKey)}</Text>
          ) : null}

          {def.id === 'tool.glab' ? (
            renderGitLabSection(snapshot, item, probe, lang, busy)
          ) : (
            <Stack gap="xs">
              <Row gap="xs" wrap>
                {def.id === 'bot.gengar-soul' ? (
                  <Button
                    size="xs"
                    variant="solid"
                    tone="accent"
                    icon="file-text"
                    disabled={busy}
                    onPress={scaffoldBotSoulAction}
                  >
                    {t(lang, 'btnScaffoldSoul')}
                  </Button>
                ) : null}

                {def.kind !== 'bot_template' &&
                def.kind !== 'voice_model' &&
                def.kind !== 'orca_connector' &&
                !probe?.detectedPresent ? (
                  <Button
                    size="xs"
                    variant="solid"
                    tone="accent"
                    icon={def.kind === 'orca_plugin' ? 'package' : 'terminal'}
                    disabled={busy}
                    onPress={() =>
                      def.kind === 'orca_plugin'
                        ? installOrcaPluginAction(def.id)
                        : installItemAction(def.id, 'package')
                    }
                  >
                    {def.kind === 'orca_plugin'
                      ? t(lang, 'btnInstallPlugin')
                      : t(lang, 'btnInstallInTerminal')}
                  </Button>
                ) : null}

                {probe?.detectedPresent && !probe.pathReady ? (
                  <Button
                    size="xs"
                    variant="outline"
                    icon="wrench"
                    disabled={busy}
                    onPress={() => applyPathFixAction(def.id)}
                  >
                    {t(lang, 'btnFixPath')}
                  </Button>
                ) : null}

                {def.id === 'tool.gh' && probe?.detectedPresent && !probe.authReady ? (
                  <Button
                    size="xs"
                    variant="outline"
                    icon="terminal"
                    disabled={busy}
                    onPress={() => installItemAction('tool.gh', 'oauth')}
                  >
                    {t(lang, 'btnOAuthInTerminal')}
                  </Button>
                ) : null}

                <Button
                  size="xs"
                  variant="outline"
                  icon="refresh"
                  disabled={busy}
                  onPress={() => verifyItemAction(def.id)}
                >
                  {def.kind === 'orca_connector' || def.kind === 'voice_model'
                    ? t(lang, 'btnCheckStatus')
                    : t(lang, 'btnVerifyNow')}
                </Button>
              </Row>

              {probe?.installCommandHint && !probe.detectedPresent && def.kind !== 'orca_connector' && def.kind !== 'voice_model' && def.kind !== 'bot_template' ? (
                <Code>{probe.installCommandHint}</Code>
              ) : null}

              {pendingApproval ? (
                <Callout tone="warning" title={t(lang, 'pluginApprovalTitle')}>
                  <Stack gap="xs">
                    <Text size="xs">
                      {t(lang, 'pluginApprovalDesc', {
                        publisher: pendingApproval.publisher,
                        source: pendingApproval.sourceLabel
                      })}
                    </Text>
                    {pendingApproval.grantsSummary.map((grant, idx) => (
                      <Text key={`${pendingApproval.itemId}-g-${idx}`} size="xs" muted>
                        • {grant}
                      </Text>
                    ))}
                    <Row gap="xs" wrap>
                      <Button
                        size="xs"
                        variant="solid"
                        tone="accent"
                        icon="check"
                        disabled={busy}
                        onPress={() =>
                          installOrcaPluginAction(pendingApproval.itemId, pendingApproval.fingerprint)
                        }
                      >
                        {t(lang, 'pluginApprovalBtn')}
                      </Button>
                      <Button
                        size="xs"
                        variant="ghost"
                        disabled={busy}
                        onPress={() => set(pluginApprovalAtom, null)}
                      >
                        {t(lang, 'pluginApprovalCancel')}
                      </Button>
                    </Row>
                  </Stack>
                </Callout>
              ) : null}

              {item.status === 'error' ? (
                <Callout tone="danger">
                  <Stack gap="xs">
                    <Text size="xs">{item.lastErrorMessage ?? t(lang, 'err.verify_incomplete')}</Text>
                    {item.remediationHintKey ? (
                      <Text size="xs" muted>
                        {t(lang, item.remediationHintKey as I18nKey)}
                      </Text>
                    ) : null}
                    <Row gap="xs">
                      <Button size="xs" variant="outline" disabled={busy} onPress={() => verifyItemAction(def.id)}>
                        {t(lang, 'btnRetry')}
                      </Button>
                      <Button size="xs" variant="ghost" disabled={busy} onPress={() => markErrorAndSkipAction(def.id)}>
                        {t(lang, 'btnSkipForNow')}
                      </Button>
                    </Row>
                  </Stack>
                </Callout>
              ) : null}
            </Stack>
          )}
        </Stack>
      ) : null}
    </Box>
  )
}

/**
 * Renders one of the 4 Yes/No onboarding setup groups (BR-03..BR-09).
 * Formula: Group-level Yes/No card -> per-item Yes/No & live verify/install/PATH/login controls.
 * Warning: Never marks completed without verified worker probe (BR-09).
 */
export function renderGroupStep(
  snapshot: SetupSnapshot,
  groupId: GroupId,
  lang: LanguageCode
) {
  const busy = read(busyAtom)
  const decision = snapshot.state.groupDecisions[groupId]
  const groupItems = CATALOG_ITEMS.filter((i) => i.groupId === groupId)

  return (
    <Stack gap="md">
      <Card
        title={groupTitle(lang, groupId)}
        description={t(lang, `group.${groupId}.desc` as I18nKey)}
      >
        <Stack gap="sm">
          <Text weight="medium">{t(lang, 'groupQuestionPrefix')}</Text>
          <Row gap="sm" wrap>
            <Button
              variant={decision === 'yes' ? 'solid' : 'outline'}
              tone="accent"
              icon="check"
              disabled={busy}
              onPress={() => setGroupDecisionAction(groupId, 'yes')}
            >
              {t(lang, 'choiceYes')}
            </Button>
            <Button
              variant={decision === 'no' ? 'solid' : 'outline'}
              tone="neutral"
              icon="close"
              disabled={busy}
              onPress={() => setGroupDecisionAction(groupId, 'no')}
            >
              {t(lang, 'choiceNo')}
            </Button>
          </Row>
        </Stack>
      </Card>

      {decision === 'no' ? (
        <Callout tone="neutral" icon="info">
          {t(lang, 'groupSkippedCallout')}
        </Callout>
      ) : (
        <Stack gap="sm">
          {groupItems.map((def) => renderCatalogItemCard(def, snapshot, lang, busy))}
        </Stack>
      )}

      <Separator />
      {renderStepFooter(lang, snapshot, busy)}
    </Stack>
  )
}

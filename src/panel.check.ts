import { defineCheck } from 'orca/testing'
import { createDefaultWizardState } from './protocol'

const gitlabState = createDefaultWizardState(1700000000000)
gitlabState.currentStep = 'group_cli'
gitlabState.gitlabConfig = {
  mode: 'self_hosted',
  hostUrl: 'https://git.company.local'
}
gitlabState.items['tool.git'] = {
  ...gitlabState.items['tool.git'],
  userChoice: 'yes',
  status: 'completed',
  preinstalled: true
}
gitlabState.items['tool.glab'] = {
  ...gitlabState.items['tool.glab'],
  userChoice: 'yes',
  status: 'error',
  lastErrorCode: 'gitlab_network',
  lastErrorMessage: 'Không kết nối được tới máy chủ GitLab. Hãy kiểm tra VPN.',
  remediationHintKey: 'hint.check_vpn_or_token'
}

const summaryState = createDefaultWizardState(1700000000000)
summaryState.currentStep = 'summary'
summaryState.items['ui.vietnamese'] = {
  ...summaryState.items['ui.vietnamese'],
  userChoice: 'yes',
  status: 'completed',
  preinstalled: true
}
summaryState.items['tool.glab'] = {
  ...summaryState.items['tool.glab'],
  userChoice: 'yes',
  status: 'error',
  lastErrorCode: 'gitlab_unauthorized',
  lastErrorMessage: 'Token hết hạn (HTTP 401).',
  remediationHintKey: 'hint.check_vpn_or_token'
}
summaryState.items['connector.slack'] = {
  ...summaryState.items['connector.slack'],
  userChoice: 'no',
  status: 'skipped'
}

export default defineCheck({
  languageGate: {},
  wizardGitLab: {
    storage: {
      'setup.language.v1': 'vi',
      'setup.state.v1': gitlabState
    }
  },
  summaryWithErrors: {
    storage: {
      'setup.language.v1': 'vi',
      'setup.state.v1': summaryState
    }
  }
})

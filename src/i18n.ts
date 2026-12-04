import type { GroupId, ItemId, LanguageCode, WizardStep } from './protocol'

const VI = {
  // Header & Navigation
  appTitle: 'Trợ lý Thiết lập Máy mới',
  appSubtitle: 'Hướng dẫn từng bước cài đặt Orca, công cụ Git/GitLab, AI & kết nối trên Windows / macOS / Linux',
  langSwitchVi: 'Tiếng Việt',
  langSwitchEn: 'English',
  btnScanAll: 'Quét lại toàn bộ',
  btnScanning: 'Đang kiểm tra...',
  btnNext: 'Tiếp tục',
  btnBack: 'Quay lại',
  btnSaveAs: 'Lưu tệp...',
  btnRetry: 'Thử lại',
  btnSkipForNow: 'Tạm bỏ qua sang bước tiếp theo',
  btnVerifyNow: 'Kiểm tra lại ngay',
  btnFixOrSetup: 'Thiết lập lại / Sửa ngay',
  btnResetProgress: 'Đặt lại tiến trình',
  progressLabel: 'Tiến độ thiết lập',
  workspaceTargetLabel: 'Workspace mở Terminal',
  workspaceAuto: 'Tự động (Workspace khả dụng)',

  // Steps
  'step.language': '0. Ngôn ngữ',
  'step.source': '1. Nguồn mẫu',
  'step.group_ui': '2. Giao diện & Plugins',
  'step.group_cli': '3. Công cụ & GitLab',
  'step.group_ai': '4. Trợ lý AI',
  'step.group_orca': '5. Bot & Kết nối',
  'step.summary': '6. Tổng kết',

  // Step 0: Language Gate
  langGateTitle: 'Chọn ngôn ngữ hiển thị (Bắt buộc)',
  langGateDesc: 'Vui lòng chọn Tiếng Việt hoặc English trước khi bắt đầu. Toàn bộ câu dẫn, hướng dẫn lấy thông tin, thông báo lỗi và báo cáo sẽ dùng ngôn ngữ bạn chọn.',
  langGateRequiredNote: 'Bạn cần chọn một ngôn ngữ bên dưới để mở khóa nút Tiếp tục.',
  langOptionViDesc: 'Giao diện & hướng dẫn hoàn toàn bằng tiếng Việt dễ hiểu.',
  langOptionEnDesc: 'Full English guided onboarding, prompts, and diagnostics.',

  // Step 1: Source & Clean Export
  sourceTitle: 'Chọn nguồn cấu hình thiết lập',
  sourceDesc: 'Bắt đầu với Bộ chuẩn mặc định hoặc nạp Bản cấu hình mẫu (.json) được xuất từ một máy Orca đã cài sẵn.',
  sourceDefaultLabel: 'Bộ chuẩn mặc định (Khuyên dùng cho máy mới)',
  sourceDefaultDesc: 'Gồm đầy đủ 4 nhóm: Giao diện Tiếng Việt & Themes, Git/GitHub/GitLab, Claude/Codex/Agy, Bot Gengar & Kết nối Orca.',
  sourceImportedLabel: 'Nạp bản cấu hình mẫu (.json) từ máy đã cài sẵn',
  sourceImportedDesc: 'Chọn tệp JSON hoặc dán nội dung để áp dụng đúng bộ plugin, công cụ và khung SOUL.md chuẩn từ đồng nghiệp.',
  importPickFileBtn: 'Chọn tệp mẫu (.json)...',
  importPasteLabel: 'Hoặc dán nội dung JSON bản cấu hình mẫu',
  importPastePlaceholder: '{"version": 1, "uiPlugins": [...], ...}',
  importApplyBtn: 'Áp dụng bản cấu hình mẫu',
  importAppliedSuccess: 'Đã áp dụng bản cấu hình mẫu "{name}".',
  exportSectionTitle: 'Xuất cấu hình mẫu sạch từ máy này (Dành cho máy đã thiết lập chuẩn)',
  exportSectionDesc: 'Tạo tệp JSON chỉ chứa danh mục công cụ/plugin/SOUL.md chuẩn. Hệ thống tự động loại bỏ toàn bộ bí mật và dữ liệu cá nhân.',
  exportColIncluded: 'Được đưa vào tệp mẫu (An toàn)',
  exportColExcluded: 'Đã tự động loại bỏ (Riêng tư & Bí mật)',
  exportBtnSave: 'Xuất tệp cấu hình mẫu (.json)',
  exportSavedMsg: 'Đã lưu tệp cấu hình mẫu sạch.',
  exportCancelledMsg: 'Đã hủy lưu tệp cấu hình mẫu.',

  // Whitelist section names & excluded categories
  'preset.sec.uiPlugins': 'Giao diện & Plugins Orca',
  'preset.sec.cliTools': 'Công cụ dòng lệnh & Git',
  'preset.sec.aiAgents': 'Trợ lý lập trình AI',
  'preset.sec.skills': 'Gói mở rộng bổ sung',
  'preset.sec.botTemplate': 'Khung cấu hình Bot mẫu (SOUL.md đã ẩn đường dẫn)',
  'preset.sec.voiceModels': 'Mô hình giọng nói nội bộ',
  'preset.sec.connectors': 'Danh mục kết nối Orca',
  'preset.exc.tokens': 'Mọi token & mật khẩu (glpat-, ghp_, gho_, sk-, xoxb-, API keys)',
  'preset.exc.vpnVps': 'Hồ sơ & khóa kết nối VPN / VPS cá nhân (openvpn-auto, vps-manager secrets)',
  'preset.exc.gitIdentity': 'Tên & email Git cá nhân (.gitconfig user.name / user.email)',
  'preset.exc.chatHistory': 'Lịch sử trò chuyện & trí nhớ riêng MEMORY.md của bot',

  // Group Prompts (Yes/No)
  groupQuestionPrefix: 'Bạn có muốn thiết lập nhóm này không?',
  choiceYes: 'Có, thiết lập',
  choiceNo: 'Không, bỏ qua',
  itemChoiceYes: 'Có',
  itemChoiceNo: 'Không',
  groupSkippedCallout: 'Nhóm này đang ở trạng thái Đã bỏ qua. Bạn có thể bấm "Có, thiết lập" bất kỳ lúc nào để mở lại.',

  'group.ui_plugins.title': 'Nhóm 1: Giao diện & Plugins Orca',
  'group.ui_plugins.desc': 'Cài đặt gói Tiếng Việt, bộ giao diện GitHub/VS Code và các plugin hỗ trợ Git Control, Excalidraw, OpenVPN, VPS Manager.',
  'group.cli_tools.title': 'Nhóm 2: Bộ công cụ làm việc & Git / GitLab',
  'group.cli_tools.desc': 'Kiểm tra và cài đặt Git, GitHub CLI (gh), GitLab CLI (glab — hỗ trợ GitLab.com và máy chủ công ty), Node.js và Python.',
  'group.ai_agents.title': 'Nhóm 3: Trợ lý lập trình AI',
  'group.ai_agents.desc': 'Kiểm tra và thiết lập Claude Code, OpenAI Codex, Antigravity (agy).',
  'group.bot_voice_connectors.title': 'Nhóm 4: Bot mẫu Gengar, Giọng nói & Kết nối Orca',
  'group.bot_voice_connectors.desc': 'Khởi tạo khung SOUL.md sạch cho bot Gengar, kiểm tra gói giọng nói nội bộ và kết nối GitHub / Linear / Slack / Google.',

  // Status badges
  'status.completed': 'Đã hoàn tất',
  'status.preinstalled': 'Đã có sẵn',
  'status.skipped': 'Đã bỏ qua',
  'status.error': 'Đang lỗi',
  'status.not_started': 'Chưa thực hiện',
  'badge.pathNeeded': 'Cần bổ sung PATH',
  'badge.authNeeded': 'Chưa đăng nhập',
  'badge.shellRestart': 'Cần mở Terminal mới / khởi động lại Orca',

  // Item titles & descriptions
  'item.ui.vietnamese.title': 'Tiếng Việt cho Orca (dohaidang.vietnamese)',
  'item.ui.vietnamese.desc': 'Gói ngôn ngữ tiếng Việt cho giao diện Orca.',
  'item.ui.github-theme.title': 'GitHub Themes (stablyai.orca-github-vscode-theme)',
  'item.ui.github-theme.desc': 'Bộ theme GitHub Dark / Light / Dimmed.',
  'item.ui.vscode-themes.title': 'VS Code Default Themes (stablyai.orca-vscode-default-themes)',
  'item.ui.vscode-themes.desc': 'Bộ theme Dark Modern / Light Modern quen thuộc.',
  'item.plugin.git-control.title': 'Git Control (satangbudsai.git-control)',
  'item.plugin.git-control.desc': 'Quản lý nhánh Git, commit graph, MR/PR và CI pipeline.',
  'item.plugin.excalidraw.title': 'Excalidraw (stablyai.orca-excalidraw)',
  'item.plugin.excalidraw.desc': 'Vẽ sơ đồ kiến trúc và wireframe ngay trong Orca.',
  'item.plugin.openvpn-auto.title': 'OpenVPN Auto (openvpn-auto)',
  'item.plugin.openvpn-auto.desc': 'Quản lý kết nối OpenVPN tiện lợi (chỉ cài plugin, không chép hồ sơ VPN riêng).',
  'item.plugin.vps-manager.title': 'VPS Manager (vps-manager)',
  'item.plugin.vps-manager.desc': 'Quản lý danh sách VPS và SSH 1 chạm (chỉ cài plugin, không chép khóa/mật khẩu cũ).',

  'item.tool.git.title': 'Git CLI (git)',
  'item.tool.git.desc': 'Công cụ quản lý mã nguồn nền tảng cho mọi kho lưu trữ.',
  'item.tool.gh.title': 'GitHub CLI (gh)',
  'item.tool.gh.desc': 'Tạo PR, xem issue và kết nối tài khoản GitHub.',
  'item.tool.glab.title': 'GitLab CLI (glab)',
  'item.tool.glab.desc': 'Cài đặt 3 chặng: Cài đặt -> Thêm PATH -> Đăng nhập GitLab.com hoặc Self-hosted.',
  'item.tool.node.title': 'Node.js & npm (node)',
  'item.tool.node.desc': 'Môi trường chạy JavaScript/TypeScript và cài gói CLI.',
  'item.tool.python.title': 'Python (python)',
  'item.tool.python.desc': 'Ngôn ngữ kịch bản phục vụ công cụ tự động hóa và AI.',

  'item.ai.claude.title': 'Claude Code CLI (claude)',
  'item.ai.claude.desc': 'Trợ lý lập trình Anthropic Claude chạy trực tiếp trong terminal.',
  'item.ai.codex.title': 'OpenAI Codex CLI (codex)',
  'item.ai.codex.desc': 'Trợ lý lập trình OpenAI Codex chạy trực tiếp trong terminal.',
  'item.ai.agy.title': 'Antigravity CLI (agy)',
  'item.ai.agy.desc': 'Trợ lý Antigravity IDE / CLI.',

  'item.bot.gengar-soul.title': 'Khung cấu hình Bot Gengar (SOUL.md)',
  'item.bot.gengar-soul.desc': 'Khởi tạo tệp SOUL.md khung chuẩn nếu chưa có (không ghi đè file cũ, không chạm MEMORY.md).',
  'item.voice.local-models.title': 'Giọng nói nội bộ (whisper-tiny & silero-vad)',
  'item.voice.local-models.desc': 'Nhận diện giọng nói ngoại tuyến trong Orca.',
  'item.connector.github.title': 'Kết nối Orca: GitHub',
  'item.connector.github.desc': 'Liên kết tài khoản GitHub để bot đọc PR/repo.',
  'item.connector.linear.title': 'Kết nối Orca: Linear',
  'item.connector.linear.desc': 'Liên kết workspace Linear để bot theo dõi ticket.',
  'item.connector.slack.title': 'Kết nối Orca: Slack',
  'item.connector.slack.desc': 'Liên kết bot vào các kênh Slack của nhóm.',
  'item.connector.google.title': 'Kết nối Orca: Google (Gmail / Calendar)',
  'item.connector.google.desc': 'Liên kết tài khoản Google cá nhân hoặc công việc.',

  // Action buttons
  btnInstallInTerminal: 'Cài đặt trong Terminal Orca',
  btnFixPath: 'Thêm vào PATH môi trường',
  btnOAuthInTerminal: 'Đăng nhập qua trình duyệt (Terminal)',
  btnScaffoldSoul: 'Khởi tạo khung SOUL.md',
  btnCheckStatus: 'Kiểm tra trạng thái',
  installLaunchedNotice: 'Đã mở tab Terminal Orca chạy lệnh cài đặt. Sau khi lệnh hoàn tất, hãy bấm "Kiểm tra lại ngay".',
  noWorkspaceError: 'Chưa có Workspace cục bộ nào mở trong Orca để chạy Terminal. Hãy mở một thư mục dự án trong Orca rồi thử lại.',

  // GitLab 3-stage panel
  gitlabSectionTitle: 'Thiết lập GitLab 3 chặng (Cài đặt -> PATH -> Đăng nhập)',
  gitlabModeLabel: 'Loại máy chủ GitLab',
  gitlabModeCloud: 'GitLab.com (Công cộng)',
  gitlabModeSelfHosted: 'GitLab riêng của công ty (Self-hosted)',
  gitlabUrlLabel: 'Địa chỉ máy chủ GitLab',
  gitlabUrlPlaceholder: 'https://git.company.local',
  gitlabUrlGuide: 'Hướng dẫn: Mở trang GitLab của công ty trên trình duyệt, copy phần địa chỉ gốc từ https:// đến hết tên miền (không thêm /dashboard hay tên project). Ví dụ hợp lệ: https://git.company.local',
  gitlabTokenLabel: 'Personal Access Token (Chỉ giữ trong RAM, không lưu ra đĩa)',
  gitlabTokenPlaceholder: 'Dán token glpat-... tại đây',
  gitlabTokenGuide: 'Cách lấy Token: Đăng nhập GitLab -> Bấm Avatar góc phải -> Preferences (Edit profile) -> Access Tokens -> Add new token -> Chọn quyền "api" và "read_user" -> Create personal access token -> Copy chuỗi bắt đầu bằng glpat-...',
  gitlabBtnTestConnection: 'Kiểm tra kết nối',
  gitlabBtnLoginStdin: 'Đăng nhập bằng Token (stdin an toàn)',
  gitlabTestOk: 'Kết nối thành công tới {host} với tài khoản @{user}.',
  gitlabLoginOk: 'Đã đăng nhập glab và xác nhận hoạt động thật trên {host}.',

  // Guides for Connectors, Voice & AI Agents
  'guide.ai.claude': 'Cài bằng npm/installer chính thức rồi chạy `claude` trong terminal để đăng nhập tài khoản Anthropic.',
  'guide.ai.codex': 'Cài bằng `npm install -g @openai/codex` rồi chạy `codex` để đăng nhập tài khoản OpenAI.',
  'guide.ai.agy': 'Cài Antigravity IDE/CLI trên máy và đảm bảo lệnh `agy` có trong PATH.',
  'guide.bot.gengar-soul': 'Kiểm tra thư mục `~/.orca/bots/gengar/SOUL.md`. Nếu chưa có, bấm "Khởi tạo khung SOUL.md" để tạo khung chuẩn an toàn.',
  'guide.voice.local-models': 'Mở Orca -> Cài đặt (Settings) -> Giọng nói (Voice / Speech) -> Tải mô hình `whisper-tiny` và `silero-vad`. Sau khi tải xong, bấm "Kiểm tra trạng thái".',
  'guide.connector.github': 'Mở Orca -> Cài đặt (Settings) -> Tích hợp (Integrations) -> Kết nối GitHub (hoặc đăng nhập `gh auth login`). Sau đó bấm "Kiểm tra trạng thái".',
  'guide.connector.linear': 'Mở Orca -> Cài đặt (Settings) -> Tích hợp (Integrations) -> Kết nối Linear hoặc nhập Linear API Key, rồi bấm "Kiểm tra trạng thái".',
  'guide.connector.slack': 'Mở Orca -> Cài đặt (Settings) -> Tích hợp (Integrations) -> Kết nối Slack (hoặc chạy `orca bot connectors --offer slack`), rồi bấm "Kiểm tra trạng thái".',
  'guide.connector.google': 'Mở Orca -> Cài đặt (Settings) -> Tích hợp (Integrations) -> Kết nối Google (hoặc chạy `orca bot connectors --offer google`), rồi bấm "Kiểm tra trạng thái".',

  // Errors & Remediation hints
  'err.preset.invalidJson': 'Tệp hoặc chuỗi JSON không đúng định dạng ({detail}). Hãy kiểm tra lại xem đã copy đầy đủ từ dấu { đến } chưa.',
  'err.preset.badVersion': 'Phiên bản tệp mẫu không được hỗ trợ (cần "version": 1). Hãy xuất lại từ phiên bản Setup Assistant mới nhất.',
  'err.gitlab_url_empty': 'Địa chỉ GitLab không được để trống.',
  'err.gitlab_url_scheme': 'Địa chỉ GitLab phải bắt đầu bằng https:// hoặc http:// (ví dụ: https://git.company.local).',
  'err.gitlab_url_invalid_chars': 'Địa chỉ không được chứa khoảng trắng hoặc ký tự đặc biệt.',
  'err.gitlab_url_malformed': 'Địa chỉ URL chưa hợp lệ. Ví dụ đúng: https://git.company.local',
  'err.token_empty': 'Vui lòng dán Personal Access Token trước khi kiểm tra hoặc đăng nhập.',
  'err.gitlab_unauthorized': 'Token không hợp lệ hoặc đã hết hạn (HTTP 401). Hãy tạo lại Personal Access Token với quyền api + read_user.',
  'err.gitlab_network': 'Không kết nối được tới máy chủ GitLab. Hãy kiểm tra lại địa chỉ URL, mạng nội bộ hoặc bật VPN công ty rồi bấm Thử lại.',
  'err.glab_missing': 'Chưa tìm thấy lệnh glab trên máy. Hãy hoàn tất Chặng 1 (Cài đặt) và Chặng 2 (Thêm PATH) trước khi đăng nhập.',
  'err.verify_incomplete': 'Kiểm tra chưa đạt đủ điều kiện chạy thật: hãy đảm bảo công cụ đã chạy được và đã đăng nhập (nếu cần).',
  'hint.open_new_terminal': 'Công cụ đã được cài hoặc cập nhật PATH mới. Hãy mở một tab Terminal mới (hoặc khởi động lại Orca) nếu shell cũ chưa nhận lệnh.',
  'hint.check_vpn_or_token': 'Kiểm tra lại kết nối VPN công ty, URL máy chủ và đảm bảo token có đủ quyền `api` + `read_user`.',
  'hint.run_admin_or_terminal': 'Nếu thiếu quyền quản trị (UAC/sudo), hãy chạy lệnh cài đặt trong tab Terminal Orca với quyền phù hợp rồi bấm Kiểm tra lại.',
  'hint.orca_settings_connector': 'Mở Settings -> Integrations trong Orca để hoàn tất đăng nhập dịch vụ này, sau đó quay lại bấm Kiểm tra trạng thái.',

  // Summary & Diagnostic Report
  summaryTitle: 'Tổng kết Trạng thái Thiết lập',
  summaryDesc: 'Kiểm tra toàn bộ kết quả trên máy mới. Bạn có thể bấm "Thiết lập lại / Sửa ngay" ở bất kỳ mục nào bị lỗi hoặc đã bỏ qua.',
  summaryStatCompleted: 'Đã hoàn tất',
  summaryStatSkipped: 'Đã bỏ qua',
  summaryStatError: 'Đang lỗi',
  summaryStatNotStarted: 'Chưa thực hiện',
  diagSectionTitle: 'Báo cáo Chẩn đoán Hỗ trợ Từ xa (Đã làm sạch bí mật)',
  diagSectionDesc: 'Tệp báo cáo đã tự động xóa bỏ mọi token, mật khẩu và tên người dùng trên đường dẫn máy để an toàn khi gửi cho đồng nghiệp hỗ trợ.',
  diagExportBtn: 'Xuất báo cáo kiểm tra (.md)',
  diagSavedMsg: 'Đã xuất báo cáo chẩn đoán sạch.',
  diagCancelledMsg: 'Đã hủy xuất báo cáo chẩn đoán.',
  btnInstallPlugin: 'Cài đặt Plugin',
  pluginApprovalTitle: 'Xác nhận cấp quyền Plugin',
  pluginApprovalDesc: 'Plugin này chạy code trên máy bạn ({publisher} · {source}). Kiểm tra quyền bên dưới rồi bấm xác nhận để cài:',
  pluginApprovalBtn: 'Xác nhận quyền & Cài đặt',
  pluginApprovalCancel: 'Hủy',
  pluginInstallOk: 'Đã cài đặt và bật {name} thành công.',
  pluginInstallFailed: 'Không thể cài plugin: {detail}',
  externalTerminalLaunchedNotice: 'Đã mở cửa sổ Terminal ngoài để cài đặt (chưa có workspace Orca đang mở). Hoàn tất xong hãy bấm "Kiểm tra lại ngay".'
} as const

export type I18nKey = keyof typeof VI

const EN: Record<I18nKey, string> = {
  appTitle: 'Setup Assistant',
  appSubtitle: 'Step-by-step setup guide for Orca, Git/GitLab CLIs, AI tools & connectors on Windows / macOS / Linux',
  langSwitchVi: 'Tiếng Việt',
  langSwitchEn: 'English',
  btnScanAll: 'Re-scan All',
  btnScanning: 'Scanning...',
  btnNext: 'Continue',
  btnBack: 'Back',
  btnSaveAs: 'Save File...',
  btnRetry: 'Retry',
  btnSkipForNow: 'Skip for now & continue',
  btnVerifyNow: 'Verify Now',
  btnFixOrSetup: 'Fix / Setup Now',
  btnResetProgress: 'Reset Progress',
  progressLabel: 'Setup Progress',
  workspaceTargetLabel: 'Terminal Workspace',
  workspaceAuto: 'Auto (Available Workspace)',

  'step.language': '0. Language',
  'step.source': '1. Source',
  'step.group_ui': '2. UI & Plugins',
  'step.group_cli': '3. CLI & GitLab',
  'step.group_ai': '4. AI Tools',
  'step.group_orca': '5. Bot & Connectors',
  'step.summary': '6. Summary',

  langGateTitle: 'Select Display Language (Required)',
  langGateDesc: 'Please choose Tiếng Việt or English before continuing. All prompts, guides, error messages, and diagnostic reports will follow your choice.',
  langGateRequiredNote: 'Select a language below to unlock the Continue button.',
  langOptionViDesc: 'Full Vietnamese guided onboarding, prompts, and diagnostics.',
  langOptionEnDesc: 'Full English guided onboarding, prompts, and diagnostics.',

  sourceTitle: 'Choose Configuration Source',
  sourceDesc: 'Start with the built-in Standard Preset or import a clean Preset (.json) exported from a reference Orca machine.',
  sourceDefaultLabel: 'Built-in Standard Preset (Recommended for new machines)',
  sourceDefaultDesc: 'Includes all 4 groups: UI & Plugins, Git/GitHub/GitLab CLIs, Claude/Codex/Agy, Bot Gengar & Orca Connectors.',
  sourceImportedLabel: 'Import Setup Preset (.json) from a reference machine',
  sourceImportedDesc: 'Pick a JSON file or paste JSON to replicate plugins, tools, and clean SOUL.md template from a teammate.',
  importPickFileBtn: 'Choose Preset File (.json)...',
  importPasteLabel: 'Or paste Setup Preset JSON below',
  importPastePlaceholder: '{"version": 1, "uiPlugins": [...], ...}',
  importApplyBtn: 'Apply Imported Preset',
  importAppliedSuccess: 'Applied preset "{name}".',
  exportSectionTitle: 'Export Clean Preset from This Machine (For reference machines)',
  exportSectionDesc: 'Creates a JSON template containing only standard catalogs and clean templates. Private data and secrets are automatically stripped.',
  exportColIncluded: 'Included in Preset (Safe)',
  exportColExcluded: 'Automatically Excluded (Private & Secrets)',
  exportBtnSave: 'Export Clean Preset (.json)',
  exportSavedMsg: 'Clean preset exported successfully.',
  exportCancelledMsg: 'Preset export cancelled.',

  'preset.sec.uiPlugins': 'Orca UI & Plugins',
  'preset.sec.cliTools': 'CLI Tools & Git',
  'preset.sec.aiAgents': 'AI Coding Assistants',
  'preset.sec.skills': 'Optional Extension Packs',
  'preset.sec.botTemplate': 'Bot Template (Path-scrubbed SOUL.md)',
  'preset.sec.voiceModels': 'Local Voice Models',
  'preset.sec.connectors': 'Orca Connectors Catalog',
  'preset.exc.tokens': 'All tokens & passwords (glpat-, ghp_, gho_, sk-, xoxb-, API keys)',
  'preset.exc.vpnVps': 'Personal VPN / VPS connection profiles & secrets',
  'preset.exc.gitIdentity': 'Personal Git identity (.gitconfig user.name / user.email)',
  'preset.exc.chatHistory': 'Chat history & bot personal MEMORY.md',

  groupQuestionPrefix: 'Do you want to set up this group?',
  choiceYes: 'Yes, set up',
  choiceNo: 'No, skip',
  itemChoiceYes: 'Yes',
  itemChoiceNo: 'No',
  groupSkippedCallout: 'This group is currently Skipped. Click "Yes, set up" anytime to configure items here.',

  'group.ui_plugins.title': 'Group 1: Orca UI & Plugins',
  'group.ui_plugins.desc': 'Install Vietnamese pack, GitHub/VS Code themes, and plugins (Git Control, Excalidraw, OpenVPN Auto, VPS Manager).',
  'group.cli_tools.title': 'Group 2: CLI Tools & Git / GitLab',
  'group.cli_tools.desc': 'Detect and configure Git, GitHub CLI (gh), GitLab CLI (glab for GitLab.com & self-hosted), Node.js, and Python.',
  'group.ai_agents.title': 'Group 3: AI Coding Assistants',
  'group.ai_agents.desc': 'Detect and configure Claude Code, OpenAI Codex, and Antigravity (agy).',
  'group.bot_voice_connectors.title': 'Group 4: Bot Gengar, Local Voice & Orca Connectors',
  'group.bot_voice_connectors.desc': 'Scaffold a clean Gengar SOUL.md template, verify local speech models, and verify GitHub / Linear / Slack / Google connectors.',

  'status.completed': 'Completed',
  'status.preinstalled': 'Preinstalled',
  'status.skipped': 'Skipped',
  'status.error': 'Error',
  'status.not_started': 'Not started',
  'badge.pathNeeded': 'PATH setup needed',
  'badge.authNeeded': 'Sign-in needed',
  'badge.shellRestart': 'Open new Terminal / restart Orca',

  'item.ui.vietnamese.title': 'Vietnamese Language Pack (dohaidang.vietnamese)',
  'item.ui.vietnamese.desc': 'Vietnamese localization pack for Orca.',
  'item.ui.github-theme.title': 'GitHub Themes (stablyai.orca-github-vscode-theme)',
  'item.ui.github-theme.desc': 'GitHub Dark / Light / Dimmed themes.',
  'item.ui.vscode-themes.title': 'VS Code Default Themes (stablyai.orca-vscode-default-themes)',
  'item.ui.vscode-themes.desc': 'VS Code Dark Modern / Light Modern themes.',
  'item.plugin.git-control.title': 'Git Control (satangbudsai.git-control)',
  'item.plugin.git-control.desc': 'Commit graph, branches, MR/PR reviews, and CI pipelines.',
  'item.plugin.excalidraw.title': 'Excalidraw (stablyai.orca-excalidraw)',
  'item.plugin.excalidraw.desc': 'Architecture diagrams and sketches inside Orca.',
  'item.plugin.openvpn-auto.title': 'OpenVPN Auto (openvpn-auto)',
  'item.plugin.openvpn-auto.desc': 'VPN connection manager (installs plugin only, never copies private VPN profiles).',
  'item.plugin.vps-manager.title': 'VPS Manager (vps-manager)',
  'item.plugin.vps-manager.desc': 'One-click SSH manager (installs plugin only, never copies old SSH keys/passwords).',

  'item.tool.git.title': 'Git CLI (git)',
  'item.tool.git.desc': 'Core version control CLI.',
  'item.tool.gh.title': 'GitHub CLI (gh)',
  'item.tool.gh.desc': 'Manage pull requests, issues, and GitHub authentication.',
  'item.tool.glab.title': 'GitLab CLI (glab)',
  'item.tool.glab.desc': '3-stage setup: Install -> Configure PATH -> Authenticate GitLab.com or Self-hosted.',
  'item.tool.node.title': 'Node.js & npm (node)',
  'item.tool.node.desc': 'JavaScript/TypeScript runtime and package manager.',
  'item.tool.python.title': 'Python (python)',
  'item.tool.python.desc': 'Python runtime for scripts and AI tooling.',

  'item.ai.claude.title': 'Claude Code CLI (claude)',
  'item.ai.claude.desc': 'Anthropic Claude coding CLI in terminal.',
  'item.ai.codex.title': 'OpenAI Codex CLI (codex)',
  'item.ai.codex.desc': 'OpenAI Codex coding CLI in terminal.',
  'item.ai.agy.title': 'Antigravity CLI (agy)',
  'item.ai.agy.desc': 'Antigravity IDE / CLI.',

  'item.bot.gengar-soul.title': 'Gengar Bot Template (SOUL.md)',
  'item.bot.gengar-soul.desc': 'Creates a clean starter SOUL.md if missing (never overwrites existing files or touches MEMORY.md).',
  'item.voice.local-models.title': 'Local Speech Models (whisper-tiny & silero-vad)',
  'item.voice.local-models.desc': 'Offline speech recognition models for Orca.',
  'item.connector.github.title': 'Orca Connector: GitHub',
  'item.connector.github.desc': 'Connects GitHub account for PR and repo workflows.',
  'item.connector.linear.title': 'Orca Connector: Linear',
  'item.connector.linear.desc': 'Connects Linear workspace for issue tracking.',
  'item.connector.slack.title': 'Orca Connector: Slack',
  'item.connector.slack.desc': 'Connects bot to Slack channels.',
  'item.connector.google.title': 'Orca Connector: Google (Gmail / Calendar)',
  'item.connector.google.desc': 'Connects Google account for mail and calendar.',

  btnInstallInTerminal: 'Install in Orca Terminal',
  btnFixPath: 'Add to User PATH',
  btnOAuthInTerminal: 'Browser OAuth Login (Terminal)',
  btnScaffoldSoul: 'Create Starter SOUL.md',
  btnCheckStatus: 'Check Status',
  installLaunchedNotice: 'Opened an Orca Terminal tab with the install command. Once finished, click "Verify Now".',
  noWorkspaceError: 'No local Workspace is open in Orca to host a Terminal tab. Open any folder/project in Orca and retry.',

  gitlabSectionTitle: 'GitLab 3-Stage Setup (Install -> PATH -> Authenticate)',
  gitlabModeLabel: 'GitLab Server Type',
  gitlabModeCloud: 'GitLab.com (Cloud)',
  gitlabModeSelfHosted: 'Company Self-hosted GitLab',
  gitlabUrlLabel: 'GitLab Server URL',
  gitlabUrlPlaceholder: 'https://git.company.local',
  gitlabUrlGuide: 'Guide: Open your company GitLab in a browser and copy the origin URL from https:// to the domain (without /dashboard or project path). Valid example: https://git.company.local',
  gitlabTokenLabel: 'Personal Access Token (RAM only — never written to disk)',
  gitlabTokenPlaceholder: 'Paste glpat-... token here',
  gitlabTokenGuide: 'Where to get a token: Sign in to GitLab -> Top-right Avatar -> Preferences -> Access Tokens -> Add new token -> Enable "api" and "read_user" scopes -> Create token -> Copy the glpat-... value.',
  gitlabBtnTestConnection: 'Test Connection',
  gitlabBtnLoginStdin: 'Login with Token (Safe stdin)',
  gitlabTestOk: 'Connected to {host} as @{user}.',
  gitlabLoginOk: 'Authenticated glab and verified live access on {host}.',

  'guide.ai.claude': 'Install via official npm/installer, then run `claude` in terminal to sign in with Anthropic.',
  'guide.ai.codex': 'Install via `npm install -g @openai/codex`, then run `codex` to sign in with OpenAI.',
  'guide.ai.agy': 'Install Antigravity IDE/CLI and verify `agy` is available in PATH.',
  'guide.bot.gengar-soul': 'Checks `~/.orca/bots/gengar/SOUL.md`. If missing, click "Create Starter SOUL.md" to generate a clean template.',
  'guide.voice.local-models': 'Open Orca -> Settings -> Voice / Speech -> Download `whisper-tiny` and `silero-vad`, then click "Check Status".',
  'guide.connector.github': 'Open Orca -> Settings -> Integrations -> Connect GitHub (or run `gh auth login`), then click "Check Status".',
  'guide.connector.linear': 'Open Orca -> Settings -> Integrations -> Connect Linear or add a Linear API key, then click "Check Status".',
  'guide.connector.slack': 'Open Orca -> Settings -> Integrations -> Connect Slack (or run `orca bot connectors --offer slack`), then click "Check Status".',
  'guide.connector.google': 'Open Orca -> Settings -> Integrations -> Connect Google (or run `orca bot connectors --offer google`), then click "Check Status".',

  'err.preset.invalidJson': 'Invalid JSON preset ({detail}). Check that the full JSON object from { to } was copied.',
  'err.preset.badVersion': 'Unsupported preset version (expected "version": 1). Re-export from the latest Setup Assistant.',
  'err.gitlab_url_empty': 'GitLab URL cannot be empty.',
  'err.gitlab_url_scheme': 'GitLab URL must start with https:// or http:// (example: https://git.company.local).',
  'err.gitlab_url_invalid_chars': 'GitLab URL cannot contain spaces or special shell characters.',
  'err.gitlab_url_malformed': 'Malformed URL. Valid example: https://git.company.local',
  'err.token_empty': 'Please paste a Personal Access Token before testing or signing in.',
  'err.gitlab_unauthorized': 'Token is invalid or expired (HTTP 401). Create a new Personal Access Token with api + read_user scopes.',
  'err.gitlab_network': 'Unable to reach the GitLab server. Verify the URL, internet connection, or company VPN and click Retry.',
  'err.glab_missing': 'glab command was not found yet. Complete Stage 1 (Install) and Stage 2 (Add PATH) first.',
  'err.verify_incomplete': 'Live verification has not passed yet: make sure the tool runs and authentication is complete (if required).',
  'hint.open_new_terminal': 'Tool or PATH was updated. Open a new Terminal tab (or restart Orca) if an older shell does not see the command yet.',
  'hint.check_vpn_or_token': 'Check your company VPN, server URL, and confirm the token includes `api` + `read_user` scopes.',
  'hint.run_admin_or_terminal': 'If elevation (UAC/sudo) is required, run the command in an elevated Orca Terminal tab and click Verify Now.',
  'hint.orca_settings_connector': 'Open Orca Settings -> Integrations to sign in, then come back and click Check Status.',

  summaryTitle: 'Setup Status Summary',
  summaryDesc: 'Review all items on this machine. Click "Fix / Setup Now" on any skipped or failed item to jump straight back to it.',
  summaryStatCompleted: 'Completed',
  summaryStatSkipped: 'Skipped',
  summaryStatError: 'Error',
  summaryStatNotStarted: 'Not started',
  diagSectionTitle: 'Remote Support Diagnostic Report (Secrets Scrubbed)',
  diagSectionDesc: 'Tokens, passwords, and local usernames in paths are automatically stripped so this report is safe to share.',
  diagExportBtn: 'Export Diagnostic Report (.md)',
  diagSavedMsg: 'Sanitized diagnostic report exported.',
  diagCancelledMsg: 'Diagnostic report export cancelled.',
  btnInstallPlugin: 'Install Plugin',
  pluginApprovalTitle: 'Confirm Plugin Permissions',
  pluginApprovalDesc: 'This plugin runs local code on your machine ({publisher} · {source}). Review permissions below and confirm to install:',
  pluginApprovalBtn: 'Approve & Install',
  pluginApprovalCancel: 'Cancel',
  pluginInstallOk: 'Installed and enabled {name}.',
  pluginInstallFailed: 'Could not install plugin: {detail}',
  externalTerminalLaunchedNotice: 'Opened an external terminal for installation (no Orca workspace open). Click "Verify Now" once done.'
}

/**
 * Translates an i18n key into Vietnamese or English with optional token interpolation.
 * Formula: Lookup lang dictionary (default 'en' when null), replace `{param}` placeholders.
 * Warning: Never returns undefined; falls back to key name if missing.
 */
export function t(
  lang: LanguageCode | null | undefined,
  key: I18nKey,
  params?: Record<string, string | number>
): string {
  const dict = lang === 'vi' ? VI : EN
  let text: string = dict[key] ?? EN[key] ?? key
  if (!params) return text
  for (const [k, v] of Object.entries(params)) {
    text = text.split(`{${k}}`).join(String(v))
  }
  return text
}

/**
 * Returns localized display title for a WizardStep.
 * Formula: Maps step id to `step.<id>` key in active language.
 * Warning: Pure helper safe for both panel and worker.
 */
export function stepLabel(lang: LanguageCode | null | undefined, step: WizardStep): string {
  return t(lang, `step.${step}`)
}

/**
 * Returns localized display title for a GroupId.
 * Formula: Maps group id to `group.<id>.title`.
 * Warning: Pure helper safe for both panel and worker.
 */
export function groupTitle(lang: LanguageCode | null | undefined, groupId: GroupId): string {
  return t(lang, `group.${groupId}.title`)
}

/**
 * Returns localized display title for an ItemId.
 * Formula: Maps item id to `item.<id>.title`.
 * Warning: Pure helper safe for both panel and worker.
 */
export function itemTitle(lang: LanguageCode | null | undefined, itemId: ItemId): string {
  return t(lang, `item.${itemId}.title`)
}

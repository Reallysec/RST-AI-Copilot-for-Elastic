// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import type { Bundle } from '@/lib/i18n'

/** 对外通道页。样板见 `shell.ts` 开头。 */
export type NotifyKey =
  | 'title'
  | 'secOutlets'
  | 'tabTargets'
  | 'tabDeliveries'
  | 'tabSmtp'
  | 'tabAudit'
  | 'deliveriesDesc'
  | 'smtpDesc'
  // 排期
  | 'periodDaily'
  | 'periodWeekly'
  | 'periodMonthly'
  | 'errLoadConfig'
  | 'errSave'
  | 'schedTitle'
  | 'schedDesc'
  | 'fieldPeriods'
  | 'fieldHour'
  | 'fieldTimezone'
  | 'fieldThreshold'
  | 'fieldDefaultThreshold'
  | 'savingDots'
  | 'saved'
  | 'saveSchedule'
  // 投递目标
  | 'chFeishu'
  | 'chDingtalk'
  | 'chWecom'
  | 'chEmail'
  | 'errDelete'
  | 'errTest'
  | 'targetsLabel'
  | 'addTarget'
  | 'noTargets'
  | 'targetDisabled'
  | 'secretSet'
  | 'secretStale'
  | 'smtpPasswordStale'
  | 'testSend'
  | 'confirmDelete'
  | 'groupCount'
  | 'rowActions'
  | 'badgeStale'
  | 'badgeNoSecret'
  | 'webhookSet'
  | 'badgeNoWebhook'
  | 'badgeRecipients'
  | 'deleteTarget'
  | 'deleteTargetBody'
  | 'noPeriods'
  | 'thresholdIs'
  | 'testOk'
  | 'testFailed'
  | 'sending'
  // 目标弹窗
  | 'errNameRequired'
  | 'errRecipientsRequired'
  | 'errWebhookRequired'
  | 'dlgCreate'
  | 'dlgEdit'
  | 'fieldChannel'
  | 'channelAria'
  | 'fieldName'
  | 'namePlaceholderEmail'
  | 'namePlaceholderChat'
  | 'teamsWebhookPlaceholder'
  | 'fieldRecipients'
  | 'recipientsHint'
  | 'fieldSecret'
  | 'secretPlaceholderSet'
  | 'webhookPlaceholderSet'
  | 'secretPlaceholderUnset'
  | 'clearSecret'
  | 'fieldBindPeriods'
  | 'enableTarget'
  // 投递记录
  | 'dvQueued'
  | 'dvSending'
  | 'dvSent'
  | 'dvFailed'
  | 'dvDead'
  | 'errResend'
  | 'errLoadDeliveries'
  | 'resendSentTitle'
  | 'resendSentBody'
  | 'deadCount'
  | 'allStatuses'
  | 'noRecordsForStatus'
  | 'noRecords'
  | 'colKind'
  | 'colChannel'
  | 'colTarget'
  | 'colStatus'
  | 'colAttempts'
  | 'colLastError'
  | 'colUpdatedAt'
  | 'colActions'
  | 'kindReport'
  | 'kindAlert'
  | 'resend'
  // SMTP
  | 'encNone'
  | 'smtpSaved'
  | 'smtpUnset'
  | 'smtpHost'
  | 'smtpEncryption'
  | 'smtpEncryptionDesc'
  | 'smtpPort'
  | 'smtpUser'
  | 'smtpUserDesc'
  | 'smtpPassword'
  | 'smtpPasswordSet'
  | 'smtpPasswordUnset'
  | 'smtpFrom'
  | 'smtpFromName'
  | 'smtpFooter'
  // 飞书应用私信（投递目标）
  | 'chFeishuApp'
  | 'faUsersCount'
  | 'faChatsCount'
  | 'faNoRecipients'
  | 'faErrRecipients'
  | 'faFieldUsers'
  | 'faLoadingUsers'
  | 'faUsersAdminOnly'
  | 'faErrLoadUsers'
  | 'faUnbound'
  | 'faNoBoundUsers'
  | 'faNoUserDb'
  | 'faFieldChats'
  | 'faChatsHint'
  // 飞书集成（应用配置）
  | 'tabFeishu'
  | 'feishuDesc'
  | 'faAdminOnly'
  | 'faSaved'
  | 'faWarnSso'
  | 'faWarnNoUserDb'
  | 'faWarnBaseUrl'
  | 'faWarnSecretStale'
  | 'faDomain'
  | 'faDomainHint'
  | 'faDomainFeishu'
  | 'faLogin'
  | 'faLoginHint'
  | 'faLoginNeedsEnterprise'
  | 'faEnterprise'
  | 'faDefaultRole'
  | 'faDefaultRoleHint'
  | 'faTenants'
  | 'faTenantsDesc'
  | 'faTokenHint'
  | 'faEncryptHint'
  | 'faRedirectUri'
  | 'faRedirectUriDesc'
  | 'faCallbackUrl'
  | 'faCallbackUrlDesc'
  | 'faSecretStale'
  | 'faSecretUnset'
  | 'faClearSecret'
  | 'faCopy'
  | 'faTest'
  | 'faTestOk'
  | 'faTestNoBot'
  | 'faTestSaveFirst'
  | 'faChecklistTitle'
  | 'faCheckBot'
  | 'faCheckWeb'
  | 'faCheckSend'
  | 'faCheckDocx'
  | 'faCheckCallback'
  | 'faCheckNotNeeded'
  | 'faAdvanced'

export const notifyCopy = {
  zh: {
    title: '对外通道',
    secOutlets: '出口配置',
    tabTargets: '投递目标',
    tabDeliveries: '投递记录',
    tabSmtp: '邮件服务器',
    tabAudit: '审计转发',
    deliveriesDesc: '失败会自动退避重试；重试到头记为「已放弃」，修好配置后可以手动重投。',
    smtpDesc: '全局一份；所有邮件目标共用，改密码只改这里。',

    periodDaily: '日报',
    periodWeekly: '周报',
    periodMonthly: '月报',
    errLoadConfig: '加载投递配置失败',
    errSave: '保存失败',
    schedTitle: '推送排期',
    schedDesc: '定时报告生成后自动推送到下方绑定了该周期的目标。',
    fieldPeriods: '推送周期',
    fieldHour: '发送时刻',
    fieldTimezone: '时区',
    fieldThreshold: '告警阈值',
    fieldDefaultThreshold: '新目标默认阈值',
    savingDots: '保存中…',
    saved: '已保存',
    saveSchedule: '保存排期',

    chFeishu: '飞书',
    chDingtalk: '钉钉',
    chWecom: '企业微信',
    chEmail: '邮件',
    errDelete: '删除失败',
    errTest: '测试失败',
    targetsLabel: '投递目标',
    addTarget: '新增目标',
    noTargets: '还没有投递目标。点「新增目标」绑定第一个群机器人或邮件收件人。',
    targetDisabled: '已停用',
    secretSet: '已设置密钥',
    secretStale: '密钥失效，请重填（网关重装后旧密文解不开）',
    smtpPasswordStale: '已保存的密码这台网关解不开（重装后旧密文失效），请重填',
    testSend: '测试发送',
    confirmDelete: '确认删除？',
    groupCount: '{n} 个',
    rowActions: '{name} 的操作',
    badgeStale: '密钥失效',
    badgeNoSecret: '未设置密钥',
    webhookSet: '已设置 webhook',
    badgeNoWebhook: '未设置 webhook',
    badgeRecipients: '{n} 个收件人',
    deleteTarget: '删除「{name}」？',
    deleteTargetBody: '这条投递目标会立即停止收到报告和告警，历史投递记录保留。此操作不可撤销。',
    noPeriods: '未绑定周期',
    thresholdIs: '阈值 {level}',
    testOk: '测试发送成功',
    testFailed: '测试失败：{err}',
    sending: '发送中…',

    errNameRequired: '请填写目标名称',
    errRecipientsRequired: '请填写收件人',
    errWebhookRequired: '请填写 webhook URL',
    dlgCreate: '新增投递目标',
    dlgEdit: '编辑投递目标',
    fieldChannel: '渠道',
    channelAria: '投递渠道',
    fieldName: '名称',
    namePlaceholderEmail: '安全运营组',
    namePlaceholderChat: 'SOC 值班群',
    teamsWebhookPlaceholder: 'https://…logic.azure.com/workflows/… 或 …webhook.office.com/…',
    fieldRecipients: '收件人',
    recipientsHint: '逗号、分号或换行分隔',
    fieldSecret: '签名密钥（secret）',
    secretPlaceholderSet: '留空不改',
    webhookPlaceholderSet: '已设置（{host}），留空不改',
    secretPlaceholderUnset: '机器人开启签名校验时才需要（可选）',
    clearSecret: '清除已设置的密钥（改为无签名）',
    fieldBindPeriods: '绑定周期',
    enableTarget: '启用该目标',

    dvQueued: '排队中',
    dvSending: '发送中',
    dvSent: '已送达',
    dvFailed: '待重试',
    dvDead: '已放弃',
    errResend: '重投失败',
    errLoadDeliveries: '投递记录加载失败',
    resendSentTitle: '再投一次「{name}」？',
    resendSentBody: '这条已经送达。重投会把同样的内容再推送一次，对方会收到两条。',
    deadCount: '{n} 条已放弃',
    allStatuses: '全部状态',
    noRecordsForStatus: '这个状态下没有记录。',
    noRecords: '暂无投递记录。',
    colKind: '类型',
    colChannel: '渠道',
    colTarget: '目标',
    colStatus: '状态',
    colAttempts: '尝试',
    colLastError: '最后错误',
    colUpdatedAt: '更新于',
    colActions: '操作',
    kindReport: '报告',
    kindAlert: '告警',
    resend: '重投',

    encNone: '不加密',
    smtpSaved: '已保存 · 邮件目标下次投递生效',
    smtpUnset: '还没配发件服务器。邮件目标会一直投递失败，报告和告警发不出去，只有投递记录里能看到原因。',
    smtpHost: '服务器地址',
    smtpEncryption: '加密方式',
    smtpEncryptionDesc: '端口会跟着变，改过的不动',
    smtpPort: '端口',
    smtpUser: '用户名',
    smtpUserDesc: '留空表示服务器不要求认证',
    smtpPassword: '密码',
    smtpPasswordSet: '已保存；留空不改',
    smtpPasswordUnset: '应用专用密码或授权码',
    smtpFrom: '发件地址',
    smtpFromName: '发件人名称',
    smtpFooter:
      '存完之后，去「投递目标」建一个邮件目标，用它的「测试发送」验证这条链路。这里只校验格式，发不发得出去要真发一封才知道。',

    chFeishuApp: '飞书应用私信',
    faUsersCount: '{n} 人',
    faChatsCount: '{n} 个群',
    faNoRecipients: '无收件人',
    faErrRecipients: '至少选一个人或填一个群 chat_id',
    faFieldUsers: '接收人（本产品账号）',
    faLoadingUsers: '读取账号…',
    faUsersAdminOnly: '账号列表需要管理员权限才能查看。',
    faErrLoadUsers: '读取账号失败',
    faUnbound: '未绑定',
    faNoBoundUsers: '账号需先用飞书扫码登录一次才能出现在这里。',
    faNoUserDb: '没有配独立用户表，没有可选的账号；只能发到群。',
    faFieldChats: '群 chat_id',
    faChatsHint: '逗号或空格分隔。应用机器人必须已经在群里。',

    tabFeishu: '飞书集成',
    feishuDesc:
      '一个飞书自建应用同时管三件事：扫码登录、以应用身份私信 / 进群推告警、告警卡片上的「已处置 / 误报 / 升级」按钮回写。',
    faAdminOnly: '飞书应用配置只有管理员能查看和修改。',
    faSaved: '已保存飞书应用配置',
    faWarnSso: '已启用 SSO，身份由 SSO 接管，飞书扫码登录不会出现在登录页。应用私信和卡片回调不受影响。',
    faWarnNoUserDb: '没有配独立用户表（RST_USER_DB_URL），首次扫码没法自动建号，扫码登录不可用。',
    faWarnBaseUrl:
      '没有设置 RST_PUBLIC_BASE_URL，「高级」里的两个回调地址是从这次请求推出来的；在反向代理后面可能不对，建议设好再去飞书后台登记。',
    faWarnSecretStale: '已保存的 App Secret 这台网关解不开（重装后旧密文失效），请重填。',
    faDomain: '版本',
    faDomainHint: '国内飞书选「飞书」；海外 Lark 选 Lark。两边的接口域名不同。',
    faDomainFeishu: '飞书',
    faLogin: '允许飞书扫码登录',
    faLoginHint: '登录页出现飞书扫码区。首次扫码会按下面的角色自动建号，之后按飞书身份认人。',
    faLoginNeedsEnterprise: '扫码登录是企业版功能。',
    faEnterprise: '企业版',
    faDefaultRole: '自动建号角色',
    faDefaultRoleHint: '第一次扫码登录的人会以这个角色建号，永远不会是管理员；之后可在「用户」页改。',
    faTenants: '允许的租户',
    faTenantsDesc: 'tenant_key，逗号分隔。留空 = 只认应用所属企业（自建应用飞书本身就限定了）。',
    faTokenHint: '「事件与回调 → 加密策略」里的 Verification Token。卡片按钮回调靠它认请求，不填则回调整条关闭。',
    faEncryptHint: '同一页的 Encrypt Key。飞书后台配了就必须在这里填上，否则回调解不开。',
    faRedirectUri: '登录重定向 URL',
    faRedirectUriDesc: '在飞书开放平台 → 安全设置 → 重定向 URL 中登记',
    faCallbackUrl: '卡片回调地址',
    faCallbackUrlDesc: '事件与回调 → 回调配置 → 卡片回传交互（或旧版「消息卡片请求网址」）',
    faSecretStale: '已保存的值解不开，请重填',
    faSecretUnset: '未设置',
    faClearSecret: '清除已保存的值',
    faCopy: '复制',
    faTest: '测试连接',
    faTestOk: '连接成功 · 机器人「{name}」',
    faTestNoBot: '凭据有效，但读不到机器人（扫码登录可用，私信和卡片不可用）：{warning}',
    faTestSaveFirst: '先保存再测试',
    faChecklistTitle: '飞书开放平台需要开通',
    faCheckBot: '应用能力 → 机器人（私信、进群、卡片）',
    faCheckWeb: '应用能力 → 网页应用（扫码登录，passport OAuth）',
    faCheckSend: '权限 im:message:send_as_bot（以应用身份发消息）',
    faCheckDocx: '权限 docx:document（报告转云文档）',
    faCheckCallback: '事件与回调 → 卡片回传交互，填上面的卡片回调地址',
    faCheckNotNeeded: '不需要：获取用户 user ID、通过手机号或邮箱获取用户 ID 等通讯录权限',
    faAdvanced: '高级',
  },
  en: {
    title: 'Outbound channels',
    secOutlets: 'Outbound configuration',
    tabTargets: 'Destinations',
    tabDeliveries: 'Delivery log',
    tabSmtp: 'Mail server',
    tabAudit: 'Audit forwarding',
    deliveriesDesc:
      'Failures retry with backoff. Once retries run out a delivery is marked "given up" — fix the configuration and resend it by hand.',
    smtpDesc: 'One server for the whole deployment. Every mail destination uses it; change the password here only.',

    periodDaily: 'Daily',
    periodWeekly: 'Weekly',
    periodMonthly: 'Monthly',
    errLoadConfig: 'Could not load the delivery configuration',
    errSave: 'Save failed',
    schedTitle: 'Schedule',
    schedDesc: 'A scheduled report is pushed to every destination below that is bound to that period.',
    fieldPeriods: 'Periods',
    fieldHour: 'Send at',
    fieldTimezone: 'Time zone',
    fieldThreshold: 'Alert threshold',
    fieldDefaultThreshold: 'Default threshold for new destinations',
    savingDots: 'Saving…',
    saved: 'Saved',
    saveSchedule: 'Save the schedule',

    chFeishu: 'Feishu',
    chDingtalk: 'DingTalk',
    chWecom: 'WeCom',
    chEmail: 'Email',
    errDelete: 'Delete failed',
    errTest: 'Test failed',
    targetsLabel: 'Destinations',
    addTarget: 'Add a destination',
    noTargets: 'No destinations yet. Add one to bind the first bot or mail recipient.',
    targetDisabled: 'disabled',
    secretSet: 'secret set',
    secretStale: 'secret unreadable — re-enter it (the gateway was reinstalled, old ciphertext cannot be opened)',
    smtpPasswordStale: 'The saved password cannot be opened by this gateway (reinstalled) — re-enter it',
    testSend: 'Send a test',
    confirmDelete: 'Delete?',
    groupCount: '{n}',
    rowActions: 'Actions for {name}',
    badgeStale: 'Secret invalid',
    badgeNoSecret: 'No secret',
    webhookSet: 'webhook set',
    badgeNoWebhook: 'No webhook',
    badgeRecipients: '{n} recipients',
    deleteTarget: 'Delete "{name}"?',
    deleteTargetBody: 'This destination stops receiving reports and alerts immediately; past deliveries are kept. This cannot be undone.',
    noPeriods: 'no period bound',
    thresholdIs: 'threshold {level}',
    testOk: 'Test delivery succeeded',
    testFailed: 'Test failed: {err}',
    sending: 'Sending…',

    errNameRequired: 'Enter a name',
    errRecipientsRequired: 'Enter the recipients',
    errWebhookRequired: 'Enter the webhook URL',
    dlgCreate: 'New destination',
    dlgEdit: 'Edit destination',
    fieldChannel: 'Channel',
    channelAria: 'Delivery channel',
    fieldName: 'Name',
    namePlaceholderEmail: 'Security operations',
    namePlaceholderChat: 'SOC on-call room',
    teamsWebhookPlaceholder: 'https://…logic.azure.com/workflows/… or …webhook.office.com/…',
    fieldRecipients: 'Recipients',
    recipientsHint: 'Separate with commas, semicolons or newlines',
    fieldSecret: 'Signing secret',
    secretPlaceholderSet: 'Leave empty to keep it',
    webhookPlaceholderSet: 'Set ({host}) — leave empty to keep it',
    secretPlaceholderUnset: 'Only needed when the bot has signature checking on (optional)',
    clearSecret: 'Clear the stored secret (switch to unsigned)',
    fieldBindPeriods: 'Bound periods',
    enableTarget: 'Enable this destination',

    dvQueued: 'Queued',
    dvSending: 'Sending',
    dvSent: 'Delivered',
    dvFailed: 'Will retry',
    dvDead: 'Given up',
    errResend: 'Resend failed',
    errLoadDeliveries: 'Could not load deliveries',
    resendSentTitle: 'Send "{name}" again?',
    resendSentBody: 'This one was already delivered. Resending pushes the same content again, so the recipients get it twice.',
    deadCount: '{n} given up',
    allStatuses: 'All statuses',
    noRecordsForStatus: 'Nothing in this status.',
    noRecords: 'No deliveries yet.',
    colKind: 'Kind',
    colChannel: 'Channel',
    colTarget: 'Destination',
    colStatus: 'Status',
    colAttempts: 'Attempts',
    colLastError: 'Last error',
    colUpdatedAt: 'Updated',
    colActions: 'Actions',
    kindReport: 'report',
    kindAlert: 'alert',
    resend: 'Resend',

    encNone: 'None',
    smtpSaved: 'Saved · takes effect on the next mail delivery',
    smtpUnset:
      'No sending server configured yet. Mail destinations will keep failing — reports and alerts go nowhere, and the reason only shows up in the delivery log.',
    smtpHost: 'Server',
    smtpEncryption: 'Encryption',
    smtpEncryptionDesc: 'The port follows it, unless you changed the port yourself',
    smtpPort: 'Port',
    smtpUser: 'Username',
    smtpUserDesc: 'Leave empty if the server requires no authentication',
    smtpPassword: 'Password',
    smtpPasswordSet: 'Stored; leave empty to keep it',
    smtpPasswordUnset: 'An app password or authorisation code',
    smtpFrom: 'From address',
    smtpFromName: 'From name',
    smtpFooter:
      'Once saved, create a mail destination under Destinations and use its Send a test to verify the path end to end. This form only checks the format — whether mail actually goes out is only known after one is sent.',

    chFeishuApp: 'Feishu app message',
    faUsersCount: '{n} people',
    faChatsCount: '{n} groups',
    faNoRecipients: 'No recipients',
    faErrRecipients: 'Pick at least one person or enter a group chat_id',
    faFieldUsers: 'Recipients (RST accounts)',
    faLoadingUsers: 'Loading accounts…',
    faUsersAdminOnly: 'Viewing the account list requires administrator access.',
    faErrLoadUsers: 'Could not load accounts',
    faUnbound: 'unbound',
    faNoBoundUsers: 'An account appears here after its owner signs in with Feishu once.',
    faNoUserDb: 'No separate user table is configured, so there are no accounts to pick; send to groups only.',
    faFieldChats: 'Group chat_id',
    faChatsHint: 'Separate with commas or spaces. The app bot must already be in the group.',

    tabFeishu: 'Feishu',
    feishuDesc:
      'One Feishu custom app covers three things: sign in with Feishu, alerts sent as the app to people or groups, and the Handled / False positive / Escalate buttons on alert cards.',
    faAdminOnly: 'Only administrators can view and change the Feishu app configuration.',
    faSaved: 'Feishu app configuration saved',
    faWarnSso:
      'SSO is enabled and owns sign-in, so Feishu sign-in will not appear on the login page. App messages and card callbacks still work.',
    faWarnNoUserDb:
      'No separate user table (RST_USER_DB_URL) is configured. The first Feishu sign-in cannot create an account, so Feishu sign-in is unavailable.',
    faWarnBaseUrl:
      'RST_PUBLIC_BASE_URL is not set, so the two callback URLs under Advanced were derived from this request. Behind a reverse proxy they may be wrong — set it before registering them in Feishu.',
    faWarnSecretStale: 'The saved App Secret cannot be opened by this gateway (reinstalled) — re-enter it.',
    faDomain: 'Edition',
    faDomainHint: 'Feishu for mainland China, Lark for the international version. They use different API domains.',
    faDomainFeishu: 'Feishu',
    faLogin: 'Allow sign-in with Feishu',
    faLoginHint:
      'Shows a Feishu QR code on the login page. The first sign-in creates an account with the role below; after that the Feishu identity is matched.',
    faLoginNeedsEnterprise: 'Sign-in with Feishu is an Enterprise feature.',
    faEnterprise: 'Enterprise',
    faDefaultRole: 'Role for new accounts',
    faDefaultRoleHint:
      'Someone signing in with Feishu for the first time gets an account with this role — never administrator. Change it later on the Users page.',
    faTenants: 'Allowed tenants',
    faTenantsDesc:
      'tenant_key values, comma separated. Leave empty to accept only the app’s own organisation (Feishu already enforces this for custom apps).',
    faTokenHint:
      'The Verification Token under Events & callbacks → Encryption. Card callbacks are authenticated with it; without it callbacks are switched off.',
    faEncryptHint: 'The Encrypt Key on the same page. If it is set in Feishu it must be entered here, or callbacks cannot be decrypted.',
    faRedirectUri: 'Sign-in redirect URL',
    faRedirectUriDesc: 'Register under Feishu Open Platform → Security settings → Redirect URLs',
    faCallbackUrl: 'Card callback URL',
    faCallbackUrlDesc: 'Events & callbacks → Callback configuration → Card action (or the legacy message card request URL)',
    faSecretStale: 'The stored value cannot be opened — re-enter it',
    faSecretUnset: 'Not set',
    faClearSecret: 'Clear the stored value',
    faCopy: 'Copy',
    faTest: 'Test connection',
    faTestOk: 'Connected · bot "{name}"',
    faTestNoBot:
      'Credentials are valid but the bot could not be read (sign-in works; messages and cards will not): {warning}',
    faTestSaveFirst: 'Save first, then test',
    faChecklistTitle: 'Enable on the Feishu Open Platform',
    faCheckBot: 'Features → Bot (direct messages, groups, cards)',
    faCheckWeb: 'Features → Web app (sign-in, passport OAuth)',
    faCheckSend: 'Permission im:message:send_as_bot (send messages as the app)',
    faCheckDocx: 'Permission docx:document (export reports to Docs)',
    faCheckCallback: 'Events & callbacks → Card action, pointing at the card callback URL above',
    faCheckNotNeeded: 'Not needed: contact permissions such as reading user IDs or looking users up by phone or email',
    faAdvanced: 'Advanced',
  },
} satisfies Bundle<NotifyKey>

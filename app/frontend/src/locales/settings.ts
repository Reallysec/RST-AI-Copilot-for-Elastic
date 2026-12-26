// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import type { Bundle } from '@/lib/i18n'

/** 系统设置页。样板见 `shell.ts` 开头。 */
export type SettingsKey =
  | 'title'
  | 'secCluster'
  | 'secDataAccess'
  | 'secVersion'
  | 'cardEsTitle'
  | 'cardDataTitle'
  | 'fieldWhitelist'
  | 'fieldMasking'
  | 'maskCloud'
  | 'maskPrivate'
  | 'maskAirgapped'
  | 'mustTestFirst'
  | 'maskingBlocked'
  // ES 连接表单
  | 'fieldClusterUrl'
  | 'errConnect'
  | 'connOk'
  | 'connFail'
  | 'connTesting'
  | 'connUnverified'
  | 'noUrlYet'
  | 'testing'
  | 'testConnection'
  | 'fieldUser'
  | 'userPlaceholder'
  | 'fieldPassword'
  | 'fieldAuth'
  | 'authBasic'
  | 'authApiKey'
  | 'fieldApiKey'
  | 'apiKeyDesc'
  | 'fieldVerifyCerts'
  | 'verifyCertsDesc'
  | 'fieldCaPath'
  | 'caPathDesc'
  | 'noListPerm'
  // 首次安装弹窗
  | 'setupOk'
  | 'setupTitle'
  | 'setupDesc'
  | 'setupLater'
  | 'setupSaving'
  | 'setupSave'
  // 审计卡
  | 'auditCardTitle'
  | 'auditForwardLocked'
  | 'auditForwardUpgrade'
  | 'auditEnable'
  | 'auditIndex'
  | 'auditIndexDesc'
  | 'syslogDesc'
  | 'webhookDesc'
  | 'keepCurrent'
  | 'tlsVerify'
  | 'tlsVerifyDesc'
  | 'tlsDefault'
  | 'tlsOn'
  | 'tlsOff'
  | 'advanced'
  // 在线更新
  | 'updateStaged'
  | 'updateCardTitle'
  | 'updateCurrentVersion'
  | 'updateFound'
  | 'updateStagedPending'
  | 'updateLatest'
  | 'updateUnchecked'
  | 'updateUncheckedShort'
  | 'updateCheckOff'
  | 'updateCheckOffShort'
  | 'updateDownloading'
  | 'updateDownload'
  | 'updateCheckNow'
  | 'updateChecking'
  | 'updInstallTitle'
  | 'updNoServiceDesc'
  | 'updManualHint'
  | 'updInstall'
  | 'updInstalling'
  | 'updRollback'
  | 'updInstallConfirmBody'
  | 'updInstallNow'
  | 'updRollbackTitle'
  | 'updRollbackBody'
  | 'updCancel'
  | 'updJobInstall'
  | 'updJobRollback'
  | 'updStateRunning'
  | 'updStateSucceeded'
  | 'updStateFailed'
  | 'updStateRolledBack'
  | 'updStateInterrupted'
  | 'updStepVerify'
  | 'updStepLoad'
  | 'updStepBackup'
  | 'updStepSwitch'
  | 'updStepHealth'
  | 'updRestarting'
  | 'updBackupFile'
  | 'updReloadHint'
  | 'updReload'
  | 'updShowLog'
  | 'updInstalledOk'
  | 'updRolledBackOk'
  | 'updJobFailed'
  | 'updMore'
  // 保存浮条
  | 'unsavedChanges'
  | 'discard'
  | 'saveAndApply'

export const settingsCopy = {
  zh: {
    title: '系统设置',
    secCluster: '集群连接',
    secDataAccess: '数据访问范围与脱敏',
    secVersion: '版本与更新',
    cardEsTitle: 'Elasticsearch 连接',
    cardDataTitle: '数据访问',
    fieldWhitelist: '索引白名单',
    fieldMasking: '字段脱敏模式',
    /* 档位名括号里留英文 —— 这三个值要和后端设置里的值对得上，排障时截图给到的
       也是同一个词。英文那边不需要括号，档位名本来就是那个词。 */
    maskCloud: '云端（cloud）',
    maskPrivate: '私有（private）',
    maskAirgapped: '离网（airgapped）',
    mustTestFirst: '请先点「测试连接」，通过后才能保存',
    maskingBlocked: '当前 license 不允许「{mode}」，可用：{available}',

    fieldClusterUrl: '集群地址',
    errConnect: '连接失败',
    connOk: '已连接',
    connFail: '连不上',
    connTesting: '测试中',
    connUnverified: '未验证',
    noUrlYet: '尚未填写地址',
    testing: '测试中',
    testConnection: '测试连接',
    fieldUser: '用户名',
    userPlaceholder: '留空表示集群未开安全认证',
    fieldPassword: '密码',
    fieldAuth: '认证方式',
    authBasic: '用户名 / 密码',
    authApiKey: 'API key',
    fieldApiKey: 'API key',
    apiKeyDesc: '填 Elasticsearch 返回的 encoded 值。换认证方式会清掉另一种的凭据。',
    fieldVerifyCerts: '校验服务端证书',
    verifyCertsDesc: '自签证书请关闭，或在下面填 CA 路径',
    fieldCaPath: 'CA 证书路径',
    caPathDesc: '容器内路径，通常是 /certs/ca.pem；填了就自动开启校验',
    noListPerm:
      '连接成功，但这个账号列不出索引。请给它 monitor + 目标索引的 read 权限，否则查询页会是空的。',

    setupOk: '已连接 · 正在加载数据',
    setupTitle: '连接到你的 Elasticsearch',
    setupDesc: '这是使用前唯一必需的一步。平台不自带存储，日志和告警都从你现有的集群里读。',
    setupLater: '稍后配置',
    setupSaving: '连接中',
    setupSave: '保存并连接',

    auditCardTitle: '审计 + 多通道转发',
    auditForwardLocked: 'Syslog / Webhook 转发是企业版功能。当前许可下这两项可以填、可以存，但不会转发，审计事件只写本地审计索引。',
    auditForwardUpgrade: '了解企业版',
    auditEnable: '启用审计',
    auditIndex: '审计索引名',
    auditIndexDesc: '默认 .rst_copilot_audit',
    syslogDesc: '可选；RFC 5424',
    webhookDesc: '可选；POST JSON',
    keepCurrent: '留空保留现值',
    tlsVerify: 'TLS 校验',
    tlsVerifyDesc: '只影响 webhook sink',
    tlsDefault: '默认（校验）',
    tlsOn: '校验',
    tlsOff: '不校验',
    advanced: '高级',

    updateStaged: '镜像已下载并暂存',
    updateCardTitle: '在线更新',
    updateCurrentVersion: '当前版本',
    updateFound: '发现新版本 {version}',
    updateStagedPending: '已暂存 {version} · 待安装',
    updateLatest: '已是最新',
    updateUnchecked: '还没连上更新源（每天自动检查一次；离线环境用离线包升级）',
    updateUncheckedShort: '未检查',
    updateCheckOff: '更新检查已关闭（RST_UPDATE_CHECK=0）。请用离线包升级。',
    updateCheckOffShort: '检查已关闭',
    updateDownloading: '下载并暂存中',
    updateDownload: '下载并暂存',
    updateCheckNow: '立即检查',
    updateChecking: '检查中…',
    updInstallTitle: '安装',
    updNoServiceDesc: '在宿主机上以 root 执行一次下面的命令，开启一键升级；之后在这里点按钮即可安装。',
    updManualHint: '不开启也可以照旧手动安装：',
    updInstall: '安装 {version}',
    updInstalling: '正在升级…',
    updRollback: '回滚到上一版',
    updInstallConfirmBody: '升级前会自动备份用户库。网关会重启，界面大约 1–2 分钟不可用；新版本健康检查不通过会自动回到当前版本。',
    updInstallNow: '开始升级',
    updRollbackTitle: '回滚到上一个版本？',
    updRollbackBody: '网关会切回上一次安装前的版本并重启，界面大约 1 分钟不可用。用户库不会被还原。',
    updCancel: '取消',
    updJobInstall: '升级',
    updJobRollback: '回滚',
    updStateRunning: '进行中',
    updStateSucceeded: '已完成',
    updStateFailed: '失败（未做改动）',
    updStateRolledBack: '失败，已自动回滚',
    updStateInterrupted: '中断',
    updStepVerify: '校验',
    updStepLoad: '加载镜像',
    updStepBackup: '备份',
    updStepSwitch: '切换',
    updStepHealth: '健康检查',
    updRestarting: '网关正在重启…',
    updBackupFile: '用户库备份：{file}（在宿主机 .rst-update/backups/ 下）',
    updReloadHint: '新版本已运行，刷新页面加载新界面。',
    updReload: '刷新页面',
    updShowLog: '查看升级日志',
    updInstalledOk: '已升级到 {version}',
    updRolledBackOk: '已回滚到 {version}',
    updJobFailed: '升级没有完成，详情见在线更新卡片。',
    updMore: '更多操作',

    unsavedChanges: '有未保存的更改',
    discard: '撤销',
    saveAndApply: '保存并应用',
  },
  en: {
    title: 'Settings',
    secCluster: 'Cluster connection',
    secDataAccess: 'Data scope and masking',
    secVersion: 'Version and updates',
    cardEsTitle: 'Elasticsearch connection',
    cardDataTitle: 'Data access',
    fieldWhitelist: 'Index allowlist',
    fieldMasking: 'Field masking',
    maskCloud: 'Cloud',
    maskPrivate: 'Private',
    maskAirgapped: 'Air-gapped',
    mustTestFirst: 'Test the connection first — it has to pass before this can be saved',
    maskingBlocked: 'This license does not allow "{mode}". Available: {available}',

    fieldClusterUrl: 'Cluster URL',
    errConnect: 'Connection failed',
    connOk: 'Connected',
    connFail: 'Unreachable',
    connTesting: 'Testing',
    connUnverified: 'Not verified',
    noUrlYet: 'No URL yet',
    testing: 'Testing',
    testConnection: 'Test connection',
    fieldUser: 'Username',
    userPlaceholder: 'Leave empty if the cluster has no security',
    fieldPassword: 'Password',
    fieldAuth: 'Authentication',
    authBasic: 'Username / password',
    authApiKey: 'API key',
    fieldApiKey: 'API key',
    apiKeyDesc: 'The "encoded" value Elasticsearch returns. Switching methods clears the credentials of the other.',
    fieldVerifyCerts: 'Verify the server certificate',
    verifyCertsDesc: 'Turn this off for self-signed certificates, or give a CA path below',
    fieldCaPath: 'CA certificate path',
    caPathDesc: 'A path inside the container, usually /certs/ca.pem; filling it turns verification on',
    noListPerm:
      'Connected, but this account cannot list indices. Give it monitor plus read on the target indices, or the query page will be empty.',

    setupOk: 'Connected · loading data',
    setupTitle: 'Connect to your Elasticsearch',
    setupDesc:
      'This is the one step required before anything else. The product stores nothing itself — logs and alerts are read from your existing cluster.',
    setupLater: 'Later',
    setupSaving: 'Connecting',
    setupSave: 'Save and connect',

    auditCardTitle: 'Audit and forwarding',
    auditForwardLocked: 'Syslog / webhook forwarding is an Enterprise feature. Under the current license you can fill in and save these fields, but nothing is forwarded: audit events go to the local audit index only.',
    auditForwardUpgrade: 'About Enterprise',
    auditEnable: 'Enable auditing',
    auditIndex: 'Audit index',
    auditIndexDesc: 'Defaults to .rst_copilot_audit',
    syslogDesc: 'Optional; RFC 5424',
    webhookDesc: 'Optional; POSTs JSON',
    keepCurrent: 'Leave empty to keep the current value',
    tlsVerify: 'TLS verification',
    tlsVerifyDesc: 'Applies to the webhook sink only',
    tlsDefault: 'Default (verify)',
    tlsOn: 'Verify',
    tlsOff: "Don't verify",
    advanced: 'Advanced',

    updateStaged: 'Image downloaded and staged',
    updateCardTitle: 'Online update',
    updateCurrentVersion: 'Current version',
    updateFound: 'Version {version} available',
    updateStagedPending: '{version} staged · not installed',
    updateLatest: 'Up to date',
    updateUnchecked: 'Not connected to the update source yet (checked daily; offline hosts upgrade with the bundle)',
    updateUncheckedShort: 'Not checked',
    updateCheckOff: 'Update checks are off (RST_UPDATE_CHECK=0). Upgrade with the delivery bundle.',
    updateCheckOffShort: 'Checks off',
    updateDownloading: 'Downloading',
    updateDownload: 'Download and stage',
    updateCheckNow: 'Check now',
    updateChecking: 'Checking…',
    updInstallTitle: 'Install',
    updNoServiceDesc: 'Run the command below once on the host as root to turn on one-click updates; after that, install from here.',
    updManualHint: 'Without it you can still install by hand:',
    updInstall: 'Install {version}',
    updInstalling: 'Updating…',
    updRollback: 'Roll back',
    updInstallConfirmBody: 'The user database is backed up first. The gateway restarts, so the console is unavailable for about 1–2 minutes. If the new version fails its health check, the current version comes back automatically.',
    updInstallNow: 'Start update',
    updRollbackTitle: 'Roll back to the previous version?',
    updRollbackBody: 'The gateway switches back to the version that ran before the last install and restarts; the console is unavailable for about a minute. The user database is not restored.',
    updCancel: 'Cancel',
    updJobInstall: 'Update',
    updJobRollback: 'Rollback',
    updStateRunning: 'In progress',
    updStateSucceeded: 'Done',
    updStateFailed: 'Failed (nothing changed)',
    updStateRolledBack: 'Failed, rolled back',
    updStateInterrupted: 'Interrupted',
    updStepVerify: 'Verify',
    updStepLoad: 'Load image',
    updStepBackup: 'Back up',
    updStepSwitch: 'Switch',
    updStepHealth: 'Health check',
    updRestarting: 'Gateway restarting…',
    updBackupFile: 'User database backup: {file} (under .rst-update/backups/ on the host)',
    updReloadHint: 'The new version is running. Reload to load the new console.',
    updReload: 'Reload',
    updShowLog: 'Show update log',
    updInstalledOk: 'Updated to {version}',
    updRolledBackOk: 'Rolled back to {version}',
    updJobFailed: 'The update did not finish; see the Online update card for details.',
    updMore: 'More actions',

    unsavedChanges: 'Unsaved changes',
    discard: 'Discard',
    saveAndApply: 'Save and apply',
  },
} satisfies Bundle<SettingsKey>

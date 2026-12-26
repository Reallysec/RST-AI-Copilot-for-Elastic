// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import type { Bundle } from '@/lib/i18n'

/** 产品激活页。样板见 `shell.ts` 开头。 */
export type LicenseKey =
  | 'title'
  | 'currentUnactivated'
  | 'currentNoEe'
  | 'trialTitle'
  | 'trialBadge'
  | 'trialDesc'
  | 'trialApply'
  | 'stUnactivated'
  | 'stValid'
  | 'stExpiring'
  | 'stGrace'
  | 'stExpired'
  | 'stRevoked'
  | 'stInvalid'
  | 'stHeartbeatLost'
  | 'stUnknown'
  | 'errStatus'
  | 'errNeedAdmin'
  | 'errPasteKey'
  | 'errFileTooLarge'
  | 'errNoToken'
  | 'errReadFile'
  | 'secMode'
  | 'modeOnline'
  | 'modeOffline'
  | 'modeOfflineBadge'
  | 'secSwap'
  | 'secDeactivate'
  | 'deactivateTitle'
  | 'deactivateHint'
  | 'confirmDeactivate'
  | 'deactivate'
  | 'secStatus'
  | 'secReactivate'
  | 'secActivate'
  | 'secBinding'
  | 'noticeHeartbeatTitle'
  | 'noticeHeartbeatDesc'
  | 'noticeExpiredTitle'
  | 'noticeExpiredDesc'
  | 'noticeRevokedTitle'
  | 'noticeRevokedDesc'
  | 'noticeInvalidTitle'
  | 'noticeInvalidDesc'
  | 'fieldLicenseId'
  | 'fieldType'
  | 'fieldEmail'
  | 'fieldExpiry'
  | 'fieldLastHeartbeat'
  | 'fieldFeatures'
  | 'secOverview'
  | 'detailTitle'
  | 'kpiStatus'
  | 'kpiNoType'
  | 'kpiExpiry'
  | 'kpiNoExpiry'
  | 'expiredDays'
  | 'daysLeft'
  | 'renewSoon'
  | 'featureAllBadge'
  | 'featureWildcardTitle'
  | 'edition_community'
  | 'edition_trial'
  | 'edition_enterprise'
  | 'secEditions'
  | 'cmpTitle'
  | 'cmpFeature'
  | 'cmpCurrent'
  | 'cmpTrialing'
  | 'cmpIncluded'
  | 'cmpNotIncluded'
  | 'cmpBase'
  | 'cmpUsers'
  | 'cmpNodes'
  | 'cmpModelCalls'
  | 'cmpUnlimited'
  | 'cardPasteTitle'
  | 'cardUploadTitle'
  | 'uploadFile'
  | 'keyLabel'
  | 'keyPlaceholder'
  | 'termsAgree'
  | 'termsLink'
  | 'termsTitle'
  | 'termsClose'
  | 'activate'
  | 'activating'
  | 'fingerprintTitle'
  | 'copyFingerprint'
  | 'okCopiedFingerprint'
  | 'errCopyFingerprint'

export const licenseCopy = {
  zh: {
    title: '产品激活',
    currentUnactivated: '当前：开源版（{status}）',
    currentNoEe: '当前：开源版。这份构建不含企业版功能；要使用企业版，请安装官方安装包，再在这里激活。',
    trialTitle: '申请 14 天试用',
    trialBadge: '免费',
    trialDesc: '申请后把控制台里的许可密钥粘贴到下方「在线激活」。',
    trialApply: '到官网申请试用',

    stUnactivated: '未激活',
    stValid: '有效',
    stExpiring: '即将到期',
    stGrace: '宽限期内',
    stExpired: '已过期',
    stRevoked: '已吊销',
    stInvalid: '无效',
    stHeartbeatLost: '心跳丢失',
    stUnknown: '状态未知',

    errStatus: '无法获取 license 状态：{detail}',
    errNeedAdmin: '需要管理员权限',
    errPasteKey: '请粘贴 license key',
    errFileTooLarge: '文件过大，请确认选择的是 license token 文件（.lic / .txt / .json）。',
    errNoToken: '未在文件中找到 license token，请检查文件，或直接粘贴密钥。',
    errReadFile: '读取文件失败，请重试或直接粘贴。',

    secMode: '激活方式',
    modeOnline: '在线激活',
    modeOffline: '离线激活',
    modeOfflineBadge: '企业版',
    secSwap: '更换或续期',
    secDeactivate: '撤销激活',
    deactivateTitle: '撤销这台主机上的 license？',
    deactivateHint: '这台主机立刻回到未激活状态，当前版本的功能要重新激活才恢复。license 本身不作废，可在这里或其他主机重新激活。',
    confirmDeactivate: '确认撤销',
    deactivate: '撤销当前 license',
    secStatus: '许可证状态',
    secReactivate: '重新激活',
    secActivate: '激活',
    secBinding: '主机绑定',

    noticeHeartbeatTitle: '许可证心跳丢失',
    noticeHeartbeatDesc:
      '本机与许可服务器失联已超过离线宽限期，产品已回到开源版，企业版功能已锁定。请检查本机到许可服务器的网络，恢复联系后自动还原。',
    noticeExpiredTitle: '许可证已过期',
    noticeExpiredDesc: '当前许可证已超过有效期，产品已回到开源版，企业版功能已锁定。续期后粘贴新的 license key 重新激活即可恢复。',
    noticeRevokedTitle: '许可证已被吊销',
    noticeRevokedDesc: '该许可证已被签发方吊销，产品已回到开源版，企业版功能已锁定。如有疑问请联系销售，获取新的 license key 后重新激活。',
    noticeInvalidTitle: '许可证无效',
    noticeInvalidDesc:
      '许可证校验未通过（签名、所属产品或主机绑定不匹配），产品已回到开源版，企业版功能已锁定。请确认粘贴的是与本机绑定的正确 license key 后重新激活。',

    fieldLicenseId: '许可证 ID',
    fieldType: '类型',
    fieldEmail: '邮箱',
    fieldExpiry: '到期',
    fieldLastHeartbeat: '最后一次心跳',
    fieldFeatures: '功能',

    secOverview: '许可证概览',
    detailTitle: '许可证详情',
    kpiStatus: '许可证状态',
    kpiNoType: '未标注类型',
    kpiExpiry: '到期',
    kpiNoExpiry: '没有到期日',
    expiredDays: '已过期 {n} 天',
    daysLeft: '还剩 {n} 天',
    renewSoon: '该续期了',
    featureAllBadge: '全部功能',
    featureWildcardTitle: '通配符：解锁全部功能（企业版）',
    edition_community: '开源版',
    edition_trial: '试用版',
    edition_enterprise: '企业版',
    secEditions: '版本对比',
    cmpTitle: '版本对比',
    cmpFeature: '功能',
    cmpCurrent: '当前',
    cmpTrialing: '试用中',
    cmpIncluded: '包含',
    cmpNotIncluded: '不包含',
    cmpBase: '智能查询、实时告警、安全态势、知识库、基线巡检等基础功能',
    cmpUsers: '用户数',
    cmpNodes: '多节点部署',
    cmpModelCalls: '模型调用次数',
    cmpUnlimited: '不限',

    cardPasteTitle: '粘贴 license key',
    cardUploadTitle: '上传离线 license',
    uploadFile: '上传 license 文件',
    keyLabel: 'license key',
    keyPlaceholder: 'ey…（粘贴销售提供的 license key）',
    termsAgree: '我已阅读并同意',
    termsLink: '企业版商业许可协议 v{version}（英文）',
    termsTitle: '企业版商业许可协议',
    termsClose: '关闭',
    activate: '激活',
    activating: '激活中…',

    fingerprintTitle: '主机指纹',
    copyFingerprint: '复制主机指纹',
    okCopiedFingerprint: '已复制主机指纹',
    errCopyFingerprint: '复制失败，请手动选中复制',
  },
  en: {
    title: 'License',
    currentUnactivated: 'Current: Open Source ({status})',
    currentNoEe: 'Current: Open Source. This build does not include the Enterprise features. To use them, install the official package and activate it here.',
    trialTitle: 'Request a 14-day trial',
    trialBadge: 'Free',
    trialDesc: 'After applying, paste the license key from the console into the Online tab below.',
    trialApply: 'Apply for a trial on reallysec.com',

    stUnactivated: 'Not activated',
    stValid: 'Valid',
    stExpiring: 'Expiring soon',
    stGrace: 'In grace period',
    stExpired: 'Expired',
    stRevoked: 'Revoked',
    stInvalid: 'Invalid',
    stHeartbeatLost: 'Heartbeat lost',
    stUnknown: 'Unknown',

    errStatus: 'Could not read the license status: {detail}',
    errNeedAdmin: 'Administrator permission required',
    errPasteKey: 'Paste a license key',
    errFileTooLarge: 'That file is too large — pick the license token file (.lic / .txt / .json).',
    errNoToken: 'No license token found in that file. Check the file, or paste the key directly.',
    errReadFile: 'Could not read the file. Try again, or paste the key directly.',

    secMode: 'Activation method',
    modeOnline: 'Online',
    modeOffline: 'Offline',
    modeOfflineBadge: 'Enterprise',
    secSwap: 'Replace or renew',
    secDeactivate: 'Deactivate',
    deactivateTitle: 'Deactivate the license on this host?',
    deactivateHint: 'This host drops to the unactivated state right away; the features of your edition come back only after you activate again. The license itself stays valid and can be activated here or on another host.',
    confirmDeactivate: 'Confirm',
    deactivate: 'Deactivate this license',
    secStatus: 'License status',
    secReactivate: 'Activate again',
    secActivate: 'Activate',
    secBinding: 'Host binding',

    noticeHeartbeatTitle: 'License heartbeat lost',
    noticeHeartbeatDesc:
      'This host has been out of contact with the license server for longer than the offline grace period, so the product is back on Open Source and Enterprise features are locked. Check the network path to the license server; everything returns once contact resumes.',
    noticeExpiredTitle: 'License expired',
    noticeExpiredDesc:
      'This license is past its term, so the product is back on Open Source and Enterprise features are locked. Renew, then paste the new license key to activate again.',
    noticeRevokedTitle: 'License revoked',
    noticeRevokedDesc:
      'The issuer revoked this license, so the product is back on Open Source and Enterprise features are locked. Contact sales for a new license key and activate again.',
    noticeInvalidTitle: 'License invalid',
    noticeInvalidDesc:
      'The license did not validate — its signature, product or host binding does not match — so the product is back on Open Source and Enterprise features are locked. Make sure the key you pasted is the one bound to this host, then activate again.',

    fieldLicenseId: 'License ID',
    fieldType: 'Type',
    fieldEmail: 'Email',
    fieldExpiry: 'Expires',
    fieldLastHeartbeat: 'Last heartbeat',
    fieldFeatures: 'Features',

    secOverview: 'License overview',
    detailTitle: 'License details',
    kpiStatus: 'License status',
    kpiNoType: 'No type recorded',
    kpiExpiry: 'Expires',
    kpiNoExpiry: 'No expiry date',
    expiredDays: 'Expired {n} days ago',
    daysLeft: '{n} days left',
    renewSoon: 'Time to renew',
    featureAllBadge: 'All features',
    featureWildcardTitle: 'Wildcard: unlocks every feature (enterprise)',
    edition_community: 'Open Source',
    edition_trial: 'Trial',
    edition_enterprise: 'Enterprise',
    secEditions: 'Editions',
    cmpTitle: 'Compare editions',
    cmpFeature: 'Feature',
    cmpCurrent: 'Current',
    cmpTrialing: 'On trial',
    cmpIncluded: 'Included',
    cmpNotIncluded: 'Not included',
    cmpBase: 'Smart query, live alerts, posture, knowledge base, baselines and every other core feature',
    cmpUsers: 'Users',
    cmpNodes: 'Multiple nodes',
    cmpModelCalls: 'Model calls',
    cmpUnlimited: 'unlimited',

    cardPasteTitle: 'Paste a license key',
    cardUploadTitle: 'Upload an offline license',
    uploadFile: 'Upload a license file',
    keyLabel: 'License key',
    keyPlaceholder: 'ey… (paste the license key sales gave you)',
    termsAgree: 'I have read and agree to the',
    termsLink: 'Commercial License Agreement v{version}',
    termsTitle: 'Commercial License Agreement',
    termsClose: 'Close',
    activate: 'Activate',
    activating: 'Activating…',

    fingerprintTitle: 'Host fingerprint',
    copyFingerprint: 'Copy the host fingerprint',
    okCopiedFingerprint: 'Host fingerprint copied',
    errCopyFingerprint: 'Could not copy — select it and copy by hand',
  },
} satisfies Bundle<LicenseKey>

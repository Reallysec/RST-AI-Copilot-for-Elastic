// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { translate } from '@/lib/i18n'
import { licenseCopy, type LicenseKey } from '@/locales/license'

/* 许可状态码是给日志看的，页面上要说人话。存的是文案键 —— 许可页四处、运营报告
   头部都渲染它（复测 N-6：报告头部原来显示 `license · valid`）。 */
const STATUS_KEY: Record<string, LicenseKey> = {
  unactivated: 'stUnactivated',
  valid: 'stValid',
  expiring: 'stExpiring',
  grace: 'stGrace',
  expired: 'stExpired',
  revoked: 'stRevoked',
  invalid: 'stInvalid',
  heartbeat_lost: 'stHeartbeatLost',
  unknown: 'stUnknown',
}

/** 认识的按当前语言翻，不认识的原样返回。 */
export function licenseStatusLabel(status: string): string {
  const key = STATUS_KEY[status]
  return key ? translate(licenseCopy, key) : status
}

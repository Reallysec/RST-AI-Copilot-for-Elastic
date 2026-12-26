// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
/*
 * 调查弹窗 / 解读弹窗里几处按钮该不该亮、该说什么的决定。抽成纯函数是为了能单测：
 * 这两个弹窗都是 portal 渲染，node 环境的 vitest 里画不出来。
 */

import { translate } from '@/lib/i18n'
import { dialogsCopy, type DialogsKey } from '@/locales/dialogs'

export type FeishuSendState = 'idle' | 'sending' | 'done' | 'error'

/**
 * 「发送到飞书」那一项的状态。
 *
 * - 只有真的发成功（`done`）才锁住、写「已发送」；失败要能重试 —— 以前 `finally`
 *   一律置成 done，接口报错也显示「已发送 ✓」并锁死。
 * - `/api/report/to-feishu` 不在只读白名单里，viewer 点了必然 403：按权限闸禁用，
 *   并把原因放进提示里。
 */
export function feishuAction(
  state: FeishuSendState,
  gate: { allowed: boolean; reason: string },
  hasData = true,
): { disabled: boolean; labelKey: DialogsKey; hint: string | null } {
  return {
    disabled: !hasData || !gate.allowed || state === 'sending' || state === 'done',
    labelKey: state === 'done' ? 'sentToFeishu' : state === 'error' ? 'sendFailedRetry' : 'sendToFeishu',
    hint: gate.allowed ? null : gate.reason,
  }
}

/**
 * 处置切到「升级」时，调查弹窗要不要自己问「推送给值班？」。
 *
 * 处置交给调用方（分诊页传了 `onDispoChange`）时不问：调用方自己会问、会推
 * （`triageEscalate`），弹窗再问一次就是连弹两个确认、飞书收到两条。
 */
export function shouldOfferEscalatePush(o: {
  delegated: boolean
  prev: string | null
  next: string
  notifyState: 'idle' | 'sending' | 'sent' | 'none' | 'error'
}): boolean {
  if (o.delegated) return false
  if (o.next !== 'escalated' || o.prev === 'escalated') return false
  return o.notifyState !== 'sending' && o.notifyState !== 'sent'
}

const CONF_KEYS: Record<string, DialogsKey> = {
  high: 'confHigh',
  medium: 'confMedium',
  low: 'confLow',
}

/** 模型给的置信度是 `high` / `medium` / `low`，界面上要显示成当前语言的词。 */
export function confidenceLabel(c: string): string {
  const key = CONF_KEYS[(c || '').toLowerCase()]
  return key ? translate(dialogsCopy, key) : c
}

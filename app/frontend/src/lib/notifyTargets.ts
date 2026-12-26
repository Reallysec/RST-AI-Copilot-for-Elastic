// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import type { NotifyDelivery, NotifyTarget } from '@/lib/api'
import type { NotifyKey } from '@/locales/notify'

/*
 * 对外通道页的几条判定，抽出来是为了能在没有 DOM 的测试里钉住。
 */

/*
 * 单选 ToggleGroup：再点一次已选中的那项，base-ui 会回一个空数组（取消选中）。
 * 原来拿 `v[0] ?? 默认值` 兜，于是渠道悄悄跳回飞书、加密方式跳回 STARTTLS（端口
 * 也跟着变）。单选组没有「都不选」这个状态：空数组 = 保持原样。
 */
export function keepSingleSelection<T extends string>(next: readonly unknown[], current: T): T {
  const v = next[0]
  return typeof v === 'string' && v ? (v as T) : current
}

export type BadgeTone = 'success-light' | 'warning-light'

/*
 * 聊天渠道目标的状态徽标。带签名的渠道（飞书、钉钉）看签名密钥；不带签名的
 * （企业微信、Slack、Teams）只有 webhook —— 原来两种都写「已设置密钥」，而后者
 * 判断的其实是 webhook_set，徽标和事实对不上。
 */
export function chatTargetBadge(
  row: Pick<NotifyTarget, 'secret_set' | 'webhook_set'>,
  signed: boolean,
): { key: NotifyKey; tone: BadgeTone } {
  if (signed) {
    return row.secret_set
      ? { key: 'secretSet', tone: 'success-light' }
      : { key: 'badgeNoSecret', tone: 'warning-light' }
  }
  return row.webhook_set
    ? { key: 'webhookSet', tone: 'success-light' }
    : { key: 'badgeNoWebhook', tone: 'warning-light' }
}

/* 排队中和发送中不给重投：前者本来就在队里，后者正被 worker 持有。 */
export function canResend(status: NotifyDelivery['status']): boolean {
  return status !== 'queued' && status !== 'sending'
}

/* 已送达的再投一次就是重复推送，先确认。失败 / 已放弃的直接重投。 */
export function resendNeedsConfirm(status: NotifyDelivery['status']): boolean {
  return status === 'sent'
}

/* 投递记录区该画什么。加载失败不是「暂无记录」。 */
export function deliveriesView(s: {
  loading: boolean
  loadError: string | null
  items: readonly unknown[] | null
}): 'loading' | 'error' | 'empty' | 'list' {
  if (s.loading) return 'loading'
  if (s.loadError) return 'error'
  if (!s.items || s.items.length === 0) return 'empty'
  return 'list'
}

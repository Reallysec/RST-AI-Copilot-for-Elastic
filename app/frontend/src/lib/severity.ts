// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { translate } from '@/lib/i18n'
import type { BadgeProps } from '@/components/reui/badge'
import { commonCopy, type CommonKey } from '@/locales/common'

/*
 * 严重度的说法，全站一份。
 *
 * 之前每个页面各写各的：告警页和通知配置有 SEV_LABEL（中文），分诊、分析记录、
 * 事件解读、深入调查直接打 `severity.toUpperCase()` —— 同一条告警在一个页面写
 * 「高」，点进弹窗变成 HIGH。
 *
 * 走 `translate()` 而不是 `useT()`：这个函数也在组件外被调用（排序、导出、
 * 拼提示串）。代价是它自己不订阅语言变化 —— 调用它的组件只要在别处用了
 * `useT()` 就会跟着重渲染，语言一改这里读到的就是新值。
 */
export const SEVERITY_ORDER = ['info', 'low', 'medium', 'high', 'critical'] as const

export type Severity = (typeof SEVERITY_ORDER)[number]

const LABEL_KEY: Record<string, CommonKey> = {
  info: 'sevInfo',
  low: 'sevLow',
  medium: 'sevMedium',
  high: 'sevHigh',
  critical: 'sevCritical',
}

/** 认识的按当前语言翻，不认识的原样返回（后端以后加档位时不会变成空白）。 */
export function severityLabel(sev: string | null | undefined): string {
  if (!sev) return '—'
  const key = LABEL_KEY[sev.toLowerCase()]
  return key ? translate(commonCopy, key) : sev
}

/*
 * 严重度的徽标颜色也只此一份（和 `Pill` 的 sev-* 映射同一张表）：一套刻度，
 * 不是调色板。全部 `-light` 淡底——和所有状态徽标同一种质感；critical
 * 和 high 同色，靠 `SeverityBadge` 里的实心红点 + 加粗区分（实底红 / 实底黑都
 * 试过，放进一排淡底徽标里像贴错了地方）。
 */
const BADGE_VARIANT: Record<Severity, BadgeProps['variant']> = {
  critical: 'destructive-light',
  high: 'destructive-light',
  medium: 'warning-light',
  low: 'secondary',
  info: 'info-light',
}

export function severityBadgeVariant(sev: string | null | undefined): BadgeProps['variant'] {
  return BADGE_VARIANT[(sev ?? '').toLowerCase() as Severity] ?? 'secondary'
}

/*
 * 严重度在图表（环形图）里的填充色，全站一份。
 *
 * 原来实时告警、运营报告、批量分诊各抄一张 SEV_FILL，安全态势干脆没传颜色，
 * 落到图表调色板上 —— 严重变成蓝色、低变成粉色，和隔壁页面的同一张图对不上。
 * 刻度和 `SeverityBadge` 同一套：越高越红。critical 是实红，high 是同一个红
 * 掺进底色的浅一档（徽标里两者同色、靠圆点区分；图上没有圆点，所以拉开深浅）。
 * 不再用前景色当 critical：深色模式下它是白的，和徽标的红对不上。
 */
export const SEVERITY_FILL: Record<Severity, string> = {
  critical: 'var(--color-destructive)',
  high: 'color-mix(in oklab, var(--color-destructive) 55%, var(--color-background))',
  medium: 'var(--color-warning)',
  low: 'var(--color-muted-foreground)',
  info: 'var(--color-info)',
}

/** 认识的档位给语义色；`informational` 按 info；不认识的给中性灰，不落到调色板上。 */
export function severityFill(sev: string | null | undefined): string {
  const k = (sev ?? '').toLowerCase()
  if (k === 'informational') return SEVERITY_FILL.info
  return SEVERITY_FILL[k as Severity] ?? 'var(--color-muted-foreground)'
}

/**
 * 严重度分布 → 环形图的切片。三张环形图（实时告警、安全态势、运营报告）共用：
 * 按严重度从高到低排（图例读成一把刻度尺，不是排行榜），去掉 0，颜色走 `severityFill`。
 */
export function severitySlices(
  rows: ReadonlyArray<{ key: string; count: number }>,
): Array<{ key: string; name: string; count: number; color: string }> {
  const rank = (k: string) => {
    const i = SEVERITY_ORDER.indexOf((k === 'informational' ? 'info' : k) as Severity)
    return i === -1 ? -1 : i
  }
  return rows
    .filter((r) => r.count > 0)
    .slice()
    .sort((a, b) => rank(b.key.toLowerCase()) - rank(a.key.toLowerCase()))
    .map((r) => ({ key: r.key, name: severityLabel(r.key), count: r.count, color: severityFill(r.key) }))
}

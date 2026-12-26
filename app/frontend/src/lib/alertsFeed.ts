// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import type { RealtimeAlert } from '@/lib/api'
import { uiLocale } from '@/lib/i18n'

/* Pure display/filter logic behind 实时告警. Lives outside the page so it can be
 * tested without a DOM: the page keeps the data flow (SSE, paging, refs), this
 * file keeps the decisions. */

export interface Filters {
  severity: string
  rule: string // already debounced
  /** 序列化的时间范围：'' | '5m' | … | 'custom:<since>..<until>'（见 time-range-picker） */
  timeRange: string
}

/* Flat display-item model the virtualizer iterates over. A 'group' item is a
 * collapsed run of consecutive same-key alerts (head = latest). When expanded,
 * its members follow as 'row' items (child) — so expansion is just more flat
 * items, keeping virtualization trivial. */
export type DisplayItem =
  | { id: string; kind: 'group'; groupKey: string; head: RealtimeAlert; count: number; expanded: boolean }
  | { id: string; kind: 'row'; alert: RealtimeAlert; child: boolean }

export function groupKeyOf(a: RealtimeAlert): string {
  return `${a.rule_id || a.rule_name}|${a.subject_field ?? ''}=${a.subject_value ?? ''}`
}

export function buildDisplayItems(
  alerts: RealtimeAlert[],
  grouped: boolean,
  expanded: Set<string>,
): DisplayItem[] {
  if (!grouped) return alerts.map((a) => ({ id: a.alert_id, kind: 'row', alert: a, child: false }))
  const out: DisplayItem[] = []
  let i = 0
  while (i < alerts.length) {
    const key = groupKeyOf(alerts[i])
    let j = i + 1
    while (j < alerts.length && groupKeyOf(alerts[j]) === key) j++
    const run = alerts.slice(i, j)
    if (run.length === 1) {
      out.push({ id: run[0].alert_id, kind: 'row', alert: run[0], child: false })
    } else {
      const expKey = key + ':' + run[0].alert_id
      const isExp = expanded.has(expKey)
      out.push({ id: 'g:' + run[0].alert_id, kind: 'group', groupKey: expKey, head: run[0], count: run.length, expanded: isExp })
      if (isExp) for (const m of run) out.push({ id: 'm:' + m.alert_id, kind: 'row', alert: m, child: true })
    }
    i = j
  }
  return out
}

// Client-side gate for live SSE alerts, mirroring the active server filters.
export function matchesFilters(
  a: RealtimeAlert,
  f: Filters,
  sinceIso?: string,
  untilIso?: string,
): boolean {
  if (f.severity && a.severity !== f.severity) return false
  if (f.rule) {
    const q = f.rule.toLowerCase()
    if (!`${a.rule_name} ${a.rule_id}`.toLowerCase().includes(q)) return false
  }
  // ponytail: lexical ISO compare — safe for the Z-normalized @timestamp the gateway emits.
  if (sinceIso && a['@timestamp'] < sinceIso) return false
  // 自定义区间有上界：窗口结束之后新来的实时告警不该插进这一屏 —— 用户正在看的
  // 是一段历史，不是「现在」。
  if (untilIso && a['@timestamp'] > untilIso) return false
  return true
}

export function formatTs(s?: string): string {
  if (!s) return '—'
  try {
    const d = new Date(s)
    if (isNaN(d.getTime())) return s
    return d.toLocaleString(uiLocale())
  } catch {
    return s
  }
}

/* 摘要卡最后一格：告警流此刻是什么状态。
 *
 * 原来标题只看 `connected`：断线写「已暂停」，用户手动暂停时反而写「实时」。
 * 三种状态各说各的；断线优先 —— 断着线时「我暂停了」已经不是要紧的那件事。 */
export type StreamState = 'live' | 'paused' | 'down'

export function streamState(connected: boolean, manualPaused: boolean): StreamState {
  if (!connected) return 'down'
  return manualPaused ? 'paused' : 'live'
}

/* 摘要卡的图标底色。图标固定是白色，
 * 所以底色必须在两种主题下都是实色 —— `bg-primary` 在深色模式下就是 `--t-fg`，
 * 也就是白色，第一格的图标白底白字看不见。 */
export const SUMMARY_ICON_BG = {
  total: 'bg-chart-1',
  urgent: 'bg-destructive',
  clear: 'bg-success',
  closed: 'bg-info',
  live: 'bg-success',
  paused: 'bg-warning',
  down: 'bg-destructive',
} as const

/* 轮询间隔。后端（alerts/ingest.py `_interval`）把小于 3 秒的值静默改成 10 ——
 * 填 1 存得进去、界面也不说，实际却是 10 秒一轮。这里在保存前就挡住。
 * 空串 = 不改 / 用默认，放行。 */
export const MIN_POLL_INTERVAL_S = 3

export function pollIntervalError(raw: string): 'invalid' | 'tooSmall' | null {
  const s = raw.trim()
  if (!s) return null
  const n = Number(s)
  if (!Number.isFinite(n)) return 'invalid'
  if (n < MIN_POLL_INTERVAL_S) return 'tooSmall'
  return null
}

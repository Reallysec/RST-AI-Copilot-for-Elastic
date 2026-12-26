// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import type { BaselineResult, BaselineRunSummary } from '@/lib/api'

/*
 * 基线结果页的取数上限和截断判定。
 *
 * 原来固定取 2000 条，超出的部分静默丢掉 —— 主机数和单机评分都按丢过的那一截
 * 算，页面上什么也不说。现在取到后端的上限（store.list_results 封顶 5000），
 * 取满了就明说「只加载了一部分」，并给出本轮汇总的总条数。
 */
export const BASELINE_RESULTS_LIMIT = 5000

export type ResultsCoverage = { truncated: boolean; loaded: number; total: number }

export function resultsCoverage(
  loaded: number,
  summary: Pick<BaselineRunSummary, 'pass' | 'fail' | 'error' | 'manual_review'> | null,
  limit: number = BASELINE_RESULTS_LIMIT,
): ResultsCoverage {
  const total = summary
    ? (summary.pass || 0) + (summary.fail || 0) + (summary.error || 0) + (summary.manual_review || 0)
    : loaded
  // 只认「取满了」：没取满就是这一轮全部的结果（stale 行不进汇总计数，两边对
  // 不齐不代表少取了）。
  const truncated = loaded >= limit
  return { truncated, loaded, total: Math.max(total, loaded) }
}

/*
 * 结果行的 key。`${host}:${rule_id}` 在同一主机同一规则出现两次时会撞（React 报
 * 重复 key，展开一行两行一起开）。带上检查时间和行号，撞不了。
 */
export function baselineRowKey(r: Pick<BaselineResult, 'host' | 'rule_id' | 'checked_at'>, i: number): string {
  return `${r.host}:${r.rule_id}:${r.checked_at ?? ''}:${i}`
}

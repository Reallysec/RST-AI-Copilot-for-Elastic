// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
/* 运营报告页的显示决策。拆出来是为了不靠 DOM 就能测：页面保留取数和状态，
 * 这里只回答「该显示什么」。 */

import { translate } from '@/lib/i18n'
import type { TimeRange } from '@/lib/timeRangePicker'
import { reportsCopy, type ReportsKey } from '@/locales/reports'
import { licenseStatusLabel } from '@/lib/licenseStatus'
import { severityLabel } from '@/lib/severity'

export type Period = 'daily' | 'weekly' | 'monthly'

const PERIOD_KEY: Record<Period, ReportsKey> = {
  daily: 'periodDaily',
  weekly: 'periodWeekly',
  monthly: 'periodMonthly',
}

/** 巡检归档里的周期（`daily` / `weekly` / `monthly`）按界面语言显示；不认识的原样返回。 */
export function periodLabel(p: string): string {
  const key = PERIOD_KEY[p as Period]
  return key ? translate(reportsCopy, key) : p
}

/**
 * 「重新生成」和出错横幅里的「重试」要发的那一次请求。两处原来各写各的，重试
 * 漏掉了自定义区间 —— 选了「昨晚两小时」、失败、点重试，生成的是过去 24 小时。
 */
export function regenerateRequest(
  period: Period | null,
  range: TimeRange | null,
): { period: Period; range: TimeRange | undefined } | null {
  if (!period) return null
  return { period, range: range ?? undefined }
}

export type PatrolView = 'adminOnly' | 'loading' | 'error' | 'empty' | 'list'

/**
 * 巡检历史那张卡显示哪一态。接口失败原来被折成空列表，于是显示「暂无巡检报告」——
 * 一句不真的话：报告可能是有的，只是这次没读到。
 */
export function patrolView(s: {
  isAdmin: boolean
  loading: boolean
  error: string | null
  items: readonly unknown[] | null
}): PatrolView {
  if (!s.isAdmin) return 'adminOnly'
  if (s.loading) return 'loading'
  if (s.error) return 'error'
  if (!s.items || s.items.length === 0) return 'empty'
  return 'list'
}

export type ProviderStatus = 'disabled' | 'failing' | 'healthy'

export function providerStatus(p: { enabled: boolean; consec_failures?: number }): ProviderStatus {
  if (!p.enabled) return 'disabled'
  return (p.consec_failures ?? 0) >= 1 ? 'failing' : 'healthy'
}

const PROVIDER_STATUS_KEY: Record<ProviderStatus, ReportsKey> = {
  disabled: 'providerDisabled',
  failing: 'providerFailing',
  healthy: 'providerHealthy',
}

export function providerStatusLabel(s: ProviderStatus): string {
  return translate(reportsCopy, PROVIDER_STATUS_KEY[s])
}

/** Provider 表头。原来是硬编码的 `ID / MODEL / BASE_URL / CONSEC FAIL`。 */
export function providerColumns(): string[] {
  return [
    '',
    translate(reportsCopy, 'colProviderId'),
    translate(reportsCopy, 'colModel'),
    translate(reportsCopy, 'colBaseUrl'),
    translate(reportsCopy, 'colStatus'),
    translate(reportsCopy, 'colConsecFail'),
  ]
}

/* 复测 N-6：报告头部原来是 `license · valid`，Top 实体副标题里的重要性是原始的
   `critical`。都按界面语言显示；不认识的值原样留着。 */

/** 报告头部的许可标签，如「许可 · 有效」。 */
export function reportLicenseTag(status: string): string {
  return `${translate(reportsCopy, 'licenseTag')} · ${licenseStatusLabel(status)}`
}

/** Top 实体一行的副标题：字段 · 重要性 · 负责人（缺的那段不写）。 */
export function entitySubtitle(r: { field: string; criticality: string | null; owner: string | null }): string {
  return [r.field, r.criticality ? severityLabel(r.criticality) : null, r.owner].filter(Boolean).join(' · ')
}

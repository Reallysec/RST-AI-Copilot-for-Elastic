// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import type { Bundle } from '@/lib/i18n'

/** 安全态势页。样板见 `shell.ts` 开头。 */
export type PostureKey =
  | 'title'
  | 'updatedAt'
  | 'autoRefresh'
  | 'clearSearch'
  | 'secKpi'
  | 'kpiTotalTitle'
  | 'kpiUrgentTitle'
  | 'kpiBaselineNever'
  | 'kpiBaselineTitle'
  | 'kpiPlatformTitle'
  | 'recentSearch'
  | 'colSeverity'
  | 'colRule'
  | 'colSubject'
  | 'colTime'
  | 'secTimeline'
  | 'timelineTitle'
  | 'unitAlerts'
  | 'noAlertsInWindow'
  | 'kpiUnreadable'
  | 'statsUnreadable'
  | 'recentUnreadable'
  | 'severityMix'
  | 'secLists'
  | 'noisyTitle'
  | 'noisyMeta'
  | 'recentTitle'
  | 'secArchive'
  | 'archivedCount'
  | 'goArchive'

export const postureCopy = {
  zh: {
    title: '安全态势',
    updatedAt: '更新于 {time}',
    autoRefresh: '自动刷新',
    clearSearch: '清空搜索',

    secKpi: '关键指标',
    kpiTotalTitle: '告警总数',
    kpiUrgentTitle: '严重 + 高危',
    kpiBaselineNever: '还没跑过巡检',
    kpiBaselineTitle: '基线不合规',
    kpiPlatformTitle: '平台异常',
    recentSearch: '搜规则 / 主体…',
    colSeverity: '严重度',
    colRule: '规则',
    colSubject: '主体',
    colTime: '时间',

    secTimeline: '告警时间线与严重度分布',
    timelineTitle: '告警时间线',
    unitAlerts: '条',
    noAlertsInWindow: '这个时间窗内没有告警',
    kpiUnreadable: '读不出来',
    statsUnreadable: '告警统计读取失败，不代表没有告警',
    recentUnreadable: '最近告警读取失败：{err}',
    severityMix: '严重度分布',

    secLists: '告警最多的规则与最新告警',
    noisyTitle: '告警最多的规则 Top 10',
    noisyMeta: '{n} 条',
    recentTitle: '最新告警 Top 10',

    secArchive: '分析记录归档',
    archivedCount: '已归档的调查与分诊 {n} 条',
    goArchive: '去分析记录',
  },
  en: {
    title: 'Security posture',
    updatedAt: 'Updated {time}',
    autoRefresh: 'Auto-refresh',
    clearSearch: 'Clear search',

    secKpi: 'Key figures',
    kpiTotalTitle: 'Alerts',
    kpiUrgentTitle: 'Critical + high',
    kpiBaselineNever: 'Never run',
    kpiBaselineTitle: 'Baseline drift',
    kpiPlatformTitle: 'Platform issues',
    recentSearch: 'Search rule / subject…',
    colSeverity: 'Severity',
    colRule: 'Rule',
    colSubject: 'Subject',
    colTime: 'Time',

    secTimeline: 'Alert timeline and severity mix',
    timelineTitle: 'Alert timeline',
    unitAlerts: 'alerts',
    noAlertsInWindow: 'No alerts in this window',
    kpiUnreadable: 'Unreadable',
    statsUnreadable: 'Could not read alert stats, which does not mean there are none',
    recentUnreadable: 'Could not read recent alerts: {err}',
    severityMix: 'Severity mix',

    secLists: 'Top rules by alerts, and the latest alerts',
    noisyTitle: 'Top 10 rules by alerts',
    noisyMeta: '{n} alerts',
    recentTitle: 'Latest 10 alerts',

    secArchive: 'Analysis archive',
    archivedCount: '{n} archived investigations and triages',
    goArchive: 'Open archive',
  },
} satisfies Bundle<PostureKey>

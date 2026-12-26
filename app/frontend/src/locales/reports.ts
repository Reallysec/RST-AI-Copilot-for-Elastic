// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import type { Bundle } from '@/lib/i18n'

/** 运营报告页。样板见 `shell.ts` 开头。 */
export type ReportsKey =
  | 'title'
  | 'secPeriod'
  | 'periodDaily'
  | 'periodWeekly'
  | 'periodMonthly'
  | 'periodCustom'
  | 'regenerate'
  | 'emptyPick'
  | 'generating'
  | 'secPatrol'
  | 'patrolTitle'
  | 'patrolEmpty'
  | 'patrolLocked'
  | 'aboutEnterprise'
  | 'patrolEmptyHint'
  | 'noBody'
  | 'downloadMd'
  | 'healthTitle'
  | 'healthWriteOk'
  | 'healthWriteFail'
  | 'healthAuditOn'
  | 'healthAuditOff'
  | 'triageTitle'
  | 'triageSummary'
  | 'triageHigh'
  | 'legacyPill'
  | 'legacyBody'
  | 'reportRange'
  | 'secExec'
  | 'secTimeline'
  | 'timelineTitle'
  | 'unitAlerts'
  | 'noAlertsInPeriod'
  | 'severityMix'
  | 'centerAlerts'
  | 'secTopRulesEntities'
  | 'topRules'
  | 'topEntities'
  | 'licenseTag'
  | 'secBaseline'
  | 'baselineTitle'
  | 'baselineEmpty'
  | 'passRate'
  | 'lastRun'
  | 'secByAction'
  | 'byActionTitle'
  | 'noActionData'
  | 'secTopIndexUser'
  | 'topIndexes'
  | 'successRate'
  | 'topUsers'
  | 'secProviders'
  | 'providersTitle'
  | 'providersEmpty'
  | 'colStatus'
  | 'colProviderId'
  | 'colModel'
  | 'colBaseUrl'
  | 'colConsecFail'
  | 'providerDisabled'
  | 'providerFailing'
  | 'providerHealthy'
  | 'patrolLoadFailed'
  | 'secAuditProviders'
  | 'secFullReport'
  | 'markdownTitle'
  | 'noData'
  | 'kpiTotal'
  | 'kpiUrgent'
  | 'kpiEntitiesLabel'
  | 'kpiEntities'
  | 'kpiAnalyzedLabel'
  | 'kpiAnalyzed'
  | 'chartCount'

export const reportsCopy = {
  zh: {
    title: '运营报告',
    secPeriod: '报告周期与时间区间',
    periodDaily: '日报',
    periodWeekly: '周报',
    periodMonthly: '月报',
    periodCustom: '自定义',
    regenerate: '重新生成',
    emptyPick: '选一个周期，生成本期安全运营报告',
    generating: '正在汇总告警态势与合规数据…',

    secPatrol: '自动巡检归档',
    patrolTitle: '自动巡检历史',
    patrolLocked: '定时生成和推送报表是企业版功能。在本页手动生成报表不受影响。',
    aboutEnterprise: '了解企业版',
    patrolEmpty: '还没有自动巡检报告。设置 RST_REPORT_SCHEDULE 开启自动生成。',
    patrolEmptyHint:
      '例如 RST_REPORT_SCHEDULE=daily,weekly,monthly。可选 RST_REPORT_WEBHOOK_URL 投递、RST_REPORT_TRIAGE_INDEX 开启分诊。',
    noBody: '（无正文）',
    downloadMd: '下载 .md',
    healthTitle: '系统健康巡检',
    healthWriteOk: '写入正常',
    healthWriteFail: '写入失败',
    healthAuditOn: '审计已开',
    healthAuditOff: '审计未开',
    triageTitle: '告警分诊巡检',
    triageSummary: '分诊 {n} 簇',
    triageHigh: ' · 高危 {n}',

    legacyPill: '旧格式报告',
    legacyBody: '此报告为旧版结构，无法显示分层卡片。若刚更新后端，请重启网关进程后重新生成。',
    reportRange: '{start} → {end} · 生成于 {generated}',

    secExec: '执行摘要',
    secTimeline: '告警时间线与严重度分布',
    timelineTitle: '告警时间线',
    unitAlerts: '条',
    noAlertsInPeriod: '这个周期没有告警',
    severityMix: '严重度分布',
    centerAlerts: '告警',

    secTopRulesEntities: 'Top 规则与 Top 实体',
    topRules: 'Top 规则',
    topEntities: 'Top 实体',
    licenseTag: '许可',

    secBaseline: '基线巡检',
    baselineTitle: '基线',
    baselineEmpty: '周期内无基线巡检',
    passRate: '通过率',
    lastRun: '最近一次运行 {time}',

    secByAction: '调用按动作分布',
    byActionTitle: '按动作分布',
    noActionData: '无 action 数据',

    secTopIndexUser: 'Top 索引与 Top 用户',
    topIndexes: 'Top 索引',
    successRate: '调用成功率 {rate}%',
    topUsers: 'Top 用户',

    secProviders: '模型服务健康',
    providersTitle: 'Provider 健康',
    providersEmpty: '暂无可用的模型服务',
    colStatus: '状态',
    colProviderId: 'ID',
    colModel: '模型',
    colBaseUrl: '接口地址',
    colConsecFail: '连续失败',
    providerDisabled: '已停用',
    providerFailing: '异常',
    providerHealthy: '正常',
    patrolLoadFailed: '读取巡检历史失败：{err}',

    secAuditProviders: '调用审计与模型服务',
    secFullReport: '报告全文',
    markdownTitle: 'Markdown 全文',
    noData: '无数据',

    kpiTotal: '告警总数',
    kpiUrgent: '严重 + 高危',
    kpiEntitiesLabel: '涉及主机 / 账号 / IP',
    kpiEntities: '受影响实体',
    kpiAnalyzedLabel: '走过调查或分诊',
    kpiAnalyzed: '已分析',
    chartCount: '次数',
  },
  en: {
    title: 'Reports',
    secPeriod: 'Reporting period',
    periodDaily: 'Daily',
    periodWeekly: 'Weekly',
    periodMonthly: 'Monthly',
    periodCustom: 'Custom',
    regenerate: 'Regenerate',
    emptyPick: 'Pick a period to generate its security operations report',
    generating: 'Aggregating alert posture and compliance data…',

    secPatrol: 'Scheduled report archive',
    patrolTitle: 'Scheduled reports',
    patrolLocked: 'Generating and sending reports on a schedule is an Enterprise feature. You can still generate reports on this page.',
    aboutEnterprise: 'About Enterprise',
    patrolEmpty: 'No scheduled reports yet. Set RST_REPORT_SCHEDULE to generate them.',
    patrolEmptyHint:
      'For example RST_REPORT_SCHEDULE=daily,weekly,monthly. Optional: RST_REPORT_WEBHOOK_URL delivers them, RST_REPORT_TRIAGE_INDEX turns on triage.',
    noBody: '(no body)',
    downloadMd: 'Download .md',
    healthTitle: 'System health check',
    healthWriteOk: 'ES write OK',
    healthWriteFail: 'ES write failed',
    healthAuditOn: 'Audit on',
    healthAuditOff: 'Audit off',
    triageTitle: 'Alert triage sweep',
    triageSummary: '{n} triage clusters',
    triageHigh: ' · {n} high',

    legacyPill: 'Legacy format',
    legacyBody:
      'This report uses the old structure and cannot be shown as tiered cards. If you just updated the backend, restart the gateway process and regenerate it.',
    reportRange: '{start} → {end} · generated {generated}',

    secExec: 'Executive summary',
    secTimeline: 'Alert timeline and severity mix',
    timelineTitle: 'Alert timeline',
    unitAlerts: 'alerts',
    noAlertsInPeriod: 'No alerts in this period',
    severityMix: 'Severity mix',
    centerAlerts: 'alerts',

    secTopRulesEntities: 'Top rules and top entities',
    topRules: 'Top rules',
    topEntities: 'Top entities',
    licenseTag: 'License',

    secBaseline: 'Baseline checks',
    baselineTitle: 'Baseline',
    baselineEmpty: 'No baseline run in this period',
    passRate: 'Pass rate',
    lastRun: 'Last run {time}',

    secByAction: 'Calls by action',
    byActionTitle: 'By action',
    noActionData: 'No action data',

    secTopIndexUser: 'Top indices and top users',
    topIndexes: 'Top indices',
    successRate: '{rate}% of calls succeeded',
    topUsers: 'Top users',

    secProviders: 'Model provider health',
    providersTitle: 'Provider health',
    providersEmpty: 'No model provider available',
    colStatus: 'Status',
    colProviderId: 'ID',
    colModel: 'Model',
    colBaseUrl: 'Base URL',
    colConsecFail: 'Consecutive failures',
    providerDisabled: 'Disabled',
    providerFailing: 'Failing',
    providerHealthy: 'Healthy',
    patrolLoadFailed: 'Could not load the patrol history: {err}',

    secAuditProviders: 'Call audit and model providers',
    secFullReport: 'Full report',
    markdownTitle: 'Markdown source',
    noData: 'No data',

    kpiTotal: 'Alerts',
    kpiUrgent: 'Critical + high',
    kpiEntitiesLabel: 'Hosts / accounts / IPs involved',
    kpiEntities: 'Entities affected',
    kpiAnalyzedLabel: 'Went through investigation or triage',
    kpiAnalyzed: 'Analysed',
    chartCount: 'Calls',
  },
} satisfies Bundle<ReportsKey>

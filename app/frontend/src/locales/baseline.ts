// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import type { Bundle } from '@/lib/i18n'

/** 基线巡检页。判定名（通过 / 不合规 / …）不在这里，它在 `common.ts` —— 表格、
    环图、筛选下拉三处共用，见 `components/baseline/verdictStyle.ts`。 */
export type BaselineKey =
  | 'title'
  | 'runNow'
  | 'running'
  | 'errLoad'
  | 'errRun'
  | 'tabResults'
  | 'tabRules'
  | 'tabRuns'
  | 'fieldMapCheck'
  | 'fieldMapHost'
  | 'fieldMapRuleKey'
  | 'fieldMapPrefix'
  | 'fieldMapSource'
  | 'fieldMapLowConfidence'
  | 'secSummary'
  | 'secTrend'
  | 'trendTitle'
  | 'unitScore'
  | 'trendEmpty'
  | 'verdictMix'
  | 'unitResults'
  | 'verdictMixEmpty'
  | 'secFilter'
  | 'filterByVerdict'
  | 'verdictAll'
  | 'countHostsResults'
  | 'resultsTruncated'
  | 'secResults'
  | 'secHostScores'
  | 'hostScoresTitle'
  | 'hostScoresDesc'
  | 'hostScoreMeta'
  | 'notScored'
  | 'kpiScoreLabel'
  | 'kpiScore'
  | 'kpiPassLabel'
  | 'kpiFail'
  | 'kpiNotScoredInfo'
  | 'kpiManual'
  | 'kpiError'
  | 'onboardIntro'
  | 'onboardShow'
  | 'onboardHide'
  | 'onboardStep1'
  | 'onboardStep1Body'
  | 'onboardStep2'
  | 'onboardStep2Body'
  | 'onboardStep3'
  | 'onboardStep3Body'
  // 结果表
  | 'colHost'
  | 'colRule'
  | 'colCategory'
  | 'colSeverity'
  | 'colVerdict'
  | 'colActual'
  | 'fieldExpected'
  | 'fieldActual'
  | 'fieldRemediation'
  | 'fieldStandardRefs'
  | 'detailToggle'
  // 规则库
  | 'errLoadRules'
  | 'errDelete'
  | 'rulesCountFiltered'
  | 'rulesCountAll'
  | 'rulesFilterPlaceholder'
  | 'rulesFilterAria'
  | 'newRule'
  | 'colRuleId'
  | 'colTitle'
  | 'colPlatform'
  | 'colJudgeOp'
  | 'colEnabled'
  | 'colSource'
  | 'colActions'
  | 'ruleEnabled'
  | 'ruleDisabled'
  | 'srcCustom'
  | 'srcBuiltin'
  | 'deleteRuleTitle'
  | 'deleteRuleBody'
  | 'rulesEmpty'
  | 'errRuleIdRequired'
  | 'errTitleRequired'
  | 'errNeedsField'
  | 'errNeedsExpected'
  | 'errNeedsQuery'
  | 'errSave'
  | 'dlgCreateRule'
  | 'dlgEditRule'
  | 'fieldRuleId'
  | 'fieldRuleIdHint'
  | 'fieldTitle'
  | 'fieldPlatform'
  | 'platformAny'
  | 'advanced'
  | 'fieldJudgeOp'
  | 'fieldJudgeField'
  | 'fieldExpectedInput'
  | 'fieldOnMissing'
  // 判定算子（judge.operator）的显示名，见 components/baseline/ruleLabels.ts
  | 'opExpectEmpty'
  | 'opExpectNonempty'
  | 'opEquals'
  | 'opNotEquals'
  | 'opGte'
  | 'opLte'
  | 'opManualReview'
  | 'opEol'
  | 'fieldCollectQuery'
  | 'fieldRemediationTpl'
  | 'fieldStandardRefsInput'
  | 'enableThisRule'
  | 'titlePlaceholder'
  | 'remediationPlaceholder'
  | 'standardRefsPlaceholder'
  // 历史轮次
  | 'errLoadRuns'
  | 'errLoadResults'
  | 'backToRuns'
  | 'openRun'
  | 'runSummary'
  | 'colFinishedAt'
  | 'colRunId'
  | 'colScore'
  | 'colPassFail'
  | 'colHostsRules'
  | 'runsEmpty'

export const baselineCopy = {
  zh: {
    title: '基线巡检',
    runNow: '立即巡检',
    running: '巡检中…',
    errLoad: '加载失败',
    errRun: '巡检失败',
    tabResults: '巡检结果',
    tabRules: '规则库',
    tabRuns: '历史轮次',

    fieldMapCheck: 'osquery 字段自检',
    fieldMapHost: '主机',
    fieldMapRuleKey: '规则键',
    fieldMapPrefix: '列前缀',
    fieldMapSource: '来源',
    fieldMapLowConfidence: '低置信度，建议核对或用 RST_BASELINE_* 覆盖',

    secSummary: '本轮概览',
    secTrend: '评分趋势与判定分布',
    trendTitle: '历次合规评分',
    unitScore: '分',
    trendEmpty: '只有这一轮，再巡检一次就有趋势了',
    verdictMix: '判定分布',
    unitResults: '条',
    verdictMixEmpty: '这一轮没有判定结果',

    secFilter: '结果筛选',
    filterByVerdict: '按判定筛选',
    verdictAll: '判定：全部',
    countHostsResults: '{hosts} 台主机 · {results} 条结果',
    resultsTruncated: '只加载了最近 {loaded} 条结果（本轮共 {total} 条）。下面的主机数和单机评分只按已加载的部分计算，顶部汇总按全部结果。',
    secResults: '巡检结果',
    secHostScores: '单机合规评分',
    hostScoresTitle: '单机合规评分',
    hostScoresDesc: '分母只算通过和不合规',
    hostScoreMeta: '通过 {pass} · 不合规 {fail}',
    notScored: '未评估',

    kpiScoreLabel: '{hosts} 台主机 × {rules} 条规则',
    kpiScore: '合规评分',
    kpiPassLabel: '通过 {pass} / 可判定 {n}',
    kpiFail: '不合规',
    kpiNotScoredInfo: '不计入评分',
    kpiManual: '待人工',
    kpiError: '异常',

    onboardIntro: '尚无巡检记录。巡检读的是主机 osquery 的采集结果，需要先把这些数据写入 Elasticsearch。',
    onboardShow: '查看接入步骤',
    onboardHide: '收起接入步骤',
    onboardStep1: '1 · 部署 osquery',
    onboardStep1Body:
      '在目标主机装 osquery，把「规则库」里的查询作为 pack 定时执行；用 Fleet / Filebeat / Logstash 把结果写入 ES 的 osquery 结果索引。',
    onboardStep2: '2 · 核对字段映射',
    onboardStep2Body:
      '自带 ELK 时，osquery 结果的主机字段、规则键、列前缀常与默认不同，用 RST_BASELINE_* 环境变量覆盖。第一次巡检后，拿不准的映射会在本页顶部提示。',
    onboardStep3: '3 · 巡检',
    onboardStep3Body: '数据就位后回到本页点「立即巡检」，即按规则逐主机判定合规。',

    colHost: '主机',
    colRule: '规则',
    colCategory: '类别',
    colSeverity: '严重度',
    colVerdict: '判定',
    colActual: '实际观测',
    fieldExpected: '期望值',
    fieldActual: '实际观测',
    fieldRemediation: '整改建议',
    fieldStandardRefs: '标准引用：',
    detailToggle: '{rule} 的详情',

    errLoadRules: '加载规则库失败',
    errDelete: '删除失败',
    rulesCountFiltered: '{shown} / {total} 条规则',
    rulesCountAll: '共 {n} 条规则',
    rulesFilterPlaceholder: '按 ID、标题、类别过滤',
    rulesFilterAria: '过滤规则',
    newRule: '新建规则',
    colRuleId: '规则 ID',
    colTitle: '标题',
    colPlatform: '平台',
    colJudgeOp: '判定算子',
    colEnabled: '启用',
    colSource: '来源',
    colActions: '操作',
    ruleEnabled: '启用',
    ruleDisabled: '停用',
    srcCustom: '自定义',
    srcBuiltin: '内置',
    deleteRuleTitle: '删除规则 {id}？',
    deleteRuleBody: '之后的巡检不再判定这一项。不可撤销。',
    rulesEmpty: '规则库为空。点「新建规则」添加第一条。',
    errRuleIdRequired: '请填写规则 ID',
    errTitleRequired: '请填写标题',
    errNeedsField: '判定算子「{op}」需要填写判定字段',
    errNeedsExpected: '判定算子「{op}」需要填写期望值',
    errNeedsQuery: '判定算子「{op}」需要填写采集查询',
    errSave: '保存失败',
    dlgCreateRule: '新建规则',
    dlgEditRule: '编辑规则',
    fieldRuleId: '规则 ID',
    fieldRuleIdHint: '3–64 个字符，只能用字母、数字和 . _ -',
    fieldTitle: '标题',
    fieldPlatform: '平台',
    platformAny: '通用',
    advanced: '高级',
    fieldJudgeOp: '判定算子',
    fieldJudgeField: '判定字段',
    fieldExpectedInput: '期望值',
    fieldOnMissing: '字段缺失时判定',
    opExpectEmpty: '结果为空',
    opExpectNonempty: '结果非空',
    opEquals: '等于',
    opNotEquals: '不等于',
    opGte: '大于等于',
    opLte: '小于等于',
    opManualReview: '人工复核',
    opEol: '系统版本停止支持（EOL）',
    fieldCollectQuery: '采集查询（osquery SQL）',
    fieldRemediationTpl: '整改模板',
    fieldStandardRefsInput: '标准引用（逗号分隔）',
    enableThisRule: '启用该规则',
    titlePlaceholder: '禁止 root 直接 SSH 登录',
    remediationPlaceholder: '编辑 /etc/ssh/sshd_config，设置 PermitRootLogin no',
    standardRefsPlaceholder: '等保2.0-8.1.4.2, CIS-5.4.1',

    errLoadRuns: '加载历史轮次失败',
    errLoadResults: '加载结果失败',
    backToRuns: '返回轮次列表',
    openRun: '查看轮次 {id}',
    runSummary: '评分 {score} · 通过 {pass} · 不合规 {fail} · {results} 条结果',
    colFinishedAt: '完成时间',
    colRunId: '轮次 ID',
    colScore: '评分',
    colPassFail: '通过 / 不合规',
    colHostsRules: '主机 × 规则',
    runsEmpty: '尚无历史轮次。',
  },
  en: {
    title: 'Baseline checks',
    runNow: 'Run now',
    running: 'Running…',
    errLoad: 'Could not load',
    errRun: 'Run failed',
    tabResults: 'Results',
    tabRules: 'Rules',
    tabRuns: 'History',

    fieldMapCheck: 'osquery field check',
    fieldMapHost: 'host',
    fieldMapRuleKey: 'rule key',
    fieldMapPrefix: 'column prefix',
    fieldMapSource: 'source',
    fieldMapLowConfidence: 'low confidence — verify it, or override with RST_BASELINE_*',

    secSummary: 'This run',
    secTrend: 'Score trend and verdict mix',
    trendTitle: 'Compliance score over time',
    unitScore: 'points',
    trendEmpty: 'Only one run so far — run it again for a trend',
    verdictMix: 'Verdict mix',
    unitResults: 'results',
    verdictMixEmpty: 'This run produced no verdicts',

    secFilter: 'Filter results',
    filterByVerdict: 'Filter by verdict',
    verdictAll: 'Verdict: all',
    countHostsResults: '{hosts} hosts · {results} results',
    resultsTruncated: 'Only the latest {loaded} results are loaded ({total} in this run). Host counts and per-host scores below cover the loaded part only; the summary at the top covers all results.',
    secResults: 'Results',
    secHostScores: 'Per-host compliance',
    hostScoresTitle: 'Per-host compliance',
    hostScoresDesc: 'Only pass and fail count toward the denominator',
    hostScoreMeta: '{pass} pass · {fail} fail',
    notScored: 'Not scored',

    kpiScoreLabel: '{hosts} hosts × {rules} rules',
    kpiScore: 'Compliance score',
    kpiPassLabel: '{pass} pass of {n} decidable',
    kpiFail: 'Fail',
    kpiNotScoredInfo: 'Does not count toward the score',
    kpiManual: 'Manual review',
    kpiError: 'Error',

    onboardIntro:
      'No runs yet. A baseline run reads osquery collection results, so those have to reach Elasticsearch first.',
    onboardShow: 'Show the setup steps',
    onboardHide: 'Hide the setup steps',
    onboardStep1: '1 · Deploy osquery',
    onboardStep1Body:
      'Install osquery on the target hosts and schedule the queries from the rule library as a pack; ship the results into the osquery results index with Fleet / Filebeat / Logstash.',
    onboardStep2: '2 · Check the field mapping',
    onboardStep2Body:
      'With your own ELK, the host field, rule key and column prefix in the osquery results often differ from the defaults; override them with RST_BASELINE_* environment variables. After the first run, an uncertain mapping is flagged at the top of this page.',
    onboardStep3: '3 · Run it',
    onboardStep3Body: 'With the data in place, come back here and press Run now.',

    colHost: 'Host',
    colRule: 'Rule',
    colCategory: 'Category',
    colSeverity: 'Severity',
    colVerdict: 'Verdict',
    colActual: 'Observed',
    fieldExpected: 'Expected',
    fieldActual: 'Observed',
    fieldRemediation: 'Remediation',
    fieldStandardRefs: 'Standards: ',
    detailToggle: 'Details for {rule}',

    errLoadRules: 'Could not load the rule library',
    errDelete: 'Delete failed',
    rulesCountFiltered: '{shown} / {total} rules',
    rulesCountAll: '{n} rules',
    rulesFilterPlaceholder: 'Filter by ID, title or category',
    rulesFilterAria: 'Filter rules',
    newRule: 'New rule',
    colRuleId: 'Rule ID',
    colTitle: 'Title',
    colPlatform: 'Platform',
    colJudgeOp: 'Judge operator',
    colEnabled: 'Enabled',
    colSource: 'Source',
    colActions: 'Actions',
    ruleEnabled: 'on',
    ruleDisabled: 'off',
    srcCustom: 'custom',
    srcBuiltin: 'built-in',
    deleteRuleTitle: 'Delete rule {id}?',
    deleteRuleBody: 'Future runs stop checking this item. This cannot be undone.',
    rulesEmpty: 'The rule library is empty. Add the first rule with New rule.',
    errRuleIdRequired: 'Enter a rule ID',
    errTitleRequired: 'Enter a title',
    errNeedsField: 'The operator "{op}" needs a judged field',
    errNeedsExpected: 'The operator "{op}" needs an expected value',
    errNeedsQuery: 'The operator "{op}" needs a collection query',
    errSave: 'Save failed',
    dlgCreateRule: 'New rule',
    dlgEditRule: 'Edit rule',
    fieldRuleId: 'Rule ID',
    fieldRuleIdHint: '3–64 characters: letters, digits, and . _ -',
    fieldTitle: 'Title',
    fieldPlatform: 'Platform',
    platformAny: 'Any',
    advanced: 'Advanced',
    fieldJudgeOp: 'Judge operator',
    fieldJudgeField: 'Judged field',
    fieldExpectedInput: 'Expected value',
    fieldOnMissing: 'Verdict when the field is missing',
    opExpectEmpty: 'Result is empty',
    opExpectNonempty: 'Result is not empty',
    opEquals: 'Equals',
    opNotEquals: 'Does not equal',
    opGte: 'Greater than or equal',
    opLte: 'Less than or equal',
    opManualReview: 'Manual review',
    opEol: 'OS version end of life (EOL)',
    fieldCollectQuery: 'Collection query (osquery SQL)',
    fieldRemediationTpl: 'Remediation template',
    fieldStandardRefsInput: 'Standard references (comma-separated)',
    enableThisRule: 'Enable this rule',
    titlePlaceholder: 'Disallow direct root SSH login',
    remediationPlaceholder: 'Edit /etc/ssh/sshd_config and set PermitRootLogin no',
    standardRefsPlaceholder: 'CIS-5.4.1, ISO27001-A.9.2.3',

    errLoadRuns: 'Could not load the run history',
    errLoadResults: 'Could not load the results',
    backToRuns: 'Back to the run list',
    openRun: 'Open run {id}',
    runSummary: 'Score {score} · {pass} pass · {fail} fail · {results} results',
    colFinishedAt: 'Finished',
    colRunId: 'Run ID',
    colScore: 'Score',
    colPassFail: 'Pass / fail',
    colHostsRules: 'Hosts × rules',
    runsEmpty: 'No runs yet.',
  },
} satisfies Bundle<BaselineKey>

// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
/*
 * Filters 组件的中文文案。组件自带的是英文默认值（filters-i18n / filters-operators），
 * 通过 `labels` 和每个字段的 `operators` 注入 —— 不改组件文件，升级时不会被覆盖。
 *
 * 只译界面上会出现的那一层（基础模式）；高级模式（分组、拖拽）这个产品没开。
 */
import type { FilterLabels } from '@/components/reui/filters/filters-types'
import {
  DEFAULT_FILTER_OPERATOR_LABELS, createFilterOperators,
} from '@/components/reui/filters/filters-operators'
import type { FilterOperator, FilterValueType } from '@/components/reui/filters/filters-types'
import type { Lang } from '@/lib/i18n'

const ZH_LABELS: Partial<FilterLabels> = {
  addFilter: '添加条件',
  clearAll: '全部清除',
  searchFields: '搜索字段…',
  searchOperators: '搜索条件…',
  searchOptions: '搜索…',
  back: '返回',
  clear: '清除',
  apply: '应用',
  discard: '放弃修改',
  empty: '没有结果',
  loading: '加载中…',
  where: '当',
  and: '且',
  or: '或',
  negate: '取反',
  remove: '移除',
  duplicate: '复制',
  filtersLabel: '筛选',
  valuePlaceholder: '输入…',
  selectPlaceholder: '选择…',
  noValue: '未填',
  selectCondition: '选择条件',
  incomplete: '条件未填完',
  // 读屏文本：英文默认值会在中文界面里念出 "Use the Right Arrow key…"。
  branchAffordance: '展开列表',
  itemCount: (count) => `${count} 项`,
  fieldsLabel: '字段',
  resultsAnnouncement: (count) => `${count} 个结果`,
  actionsLabel: '操作',
  countAnnouncement: (count) => `已应用 ${count} 个条件`,
  keyboardHint: (mode, dir) => {
    const open = dir === 'rtl' ? '左' : '右'
    const back = dir === 'rtl' ? '右' : '左'
    if (mode === 'tree') return `按${open}方向键展开，按${back}方向键收起。`
    if (mode === 'columns') return `按${open}方向键打开下一列，按${back}方向键返回。`
    return `按${open}方向键展开子项，按${back}方向键返回。`
  },
  // 字段选择器的 live region 播报（复测 N-3）：不译的话会念 "Top level, 4 items"。
  rootAnnouncement: (count) => `字段，${count} 项`,
  expandedAnnouncement: (label, count) => `${label} 已展开，${count} 项`,
  collapsedAnnouncement: (label) => `${label} 已收起`,
  levelAnnouncement: (parentLabel, depth, count) => `${parentLabel}，第 ${depth} 层，${count} 项`,
  searchingAnnouncement: '搜索中…',
}

const ZH_OPERATORS = createFilterOperators({
  ...DEFAULT_FILTER_OPERATOR_LABELS,
  contains: '包含',
  not_contains: '不包含',
  starts_with: '开头是',
  ends_with: '结尾是',
  is: '是',
  is_not: '不是',
  is_any_of: '是其中之一',
  is_none_of: '都不是',
  eq: '等于',
  neq: '不等于',
  gt: '大于',
  gte: '大于等于',
  lt: '小于',
  lte: '小于等于',
  between: '介于',
  not_between: '不介于',
  is_before: '早于',
  is_after: '晚于',
  empty: '为空',
  not_empty: '不为空',
})

const EN_OPERATORS = createFilterOperators(DEFAULT_FILTER_OPERATOR_LABELS)

export function filterLabelsFor(lang: Lang): Partial<FilterLabels> | undefined {
  return lang === 'zh' ? ZH_LABELS : undefined
}

/** 某种字段类型在这个语言下的运算符表；`only` 限定到这几个（简单页面用不上 27 个）。 */
export function filterOperatorsFor(lang: Lang, type: FilterValueType, only?: string[]): FilterOperator[] {
  const all = (lang === 'zh' ? ZH_OPERATORS : EN_OPERATORS)[type]
  return only ? all.filter((o) => only.includes(o.value)) : all
}

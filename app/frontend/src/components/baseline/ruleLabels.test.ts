// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { afterEach, describe, expect, it } from 'vitest'

import { onMissingLabel, operatorLabel } from '@/components/baseline/ruleLabels'
import { setLang } from '@/lib/i18n'
import rulesTabSrc from './BaselineRulesTab.tsx?raw'

afterEach(() => setLang('zh'))

/* 2026-11-22 复测 N-6：规则表和编辑框直接显示 expect_empty / gte / error。 */
describe('baseline rule labels', () => {
  it('operators read as words in zh and en, unknown ones pass through', () => {
    setLang('zh')
    expect(operatorLabel('expect_empty')).toBe('结果为空')
    expect(operatorLabel('gte')).toBe('大于等于')
    setLang('en')
    expect(operatorLabel('expect_empty')).toBe('Result is empty')
    expect(operatorLabel('gte')).toBe('Greater than or equal')
    expect(operatorLabel('future_op')).toBe('future_op')
  })

  it('every operator the editor offers has a label', () => {
    for (const op of ['expect_empty', 'expect_nonempty', 'equals', 'not_equals', 'gte', 'lte', 'manual_review', 'eol']) {
      setLang('zh')
      expect(operatorLabel(op)).not.toBe(op)
      setLang('en')
      expect(operatorLabel(op)).not.toBe(op)
    }
  })

  it('on_missing reuses the verdict names', () => {
    setLang('zh')
    expect(onMissingLabel('error')).toBe('异常')
    expect(onMissingLabel('pass')).toBe('通过')
    setLang('en')
    expect(onMissingLabel('fail')).toBe('Fail')
  })

  // 表格单元和两个下拉的接线：组件要拉数据，SSR 渲染不到列表和弹窗，只能读源码。
  it('the table and both selects use the labels, not the raw key', () => {
    expect(rulesTabSrc).toContain('{operatorLabel(rule.judge.operator)}')
    expect(rulesTabSrc).toMatch(/options=\{OPERATORS\} render=\{operatorLabel\}/)
    expect(rulesTabSrc).toMatch(/options=\{ON_MISSING\} render=\{onMissingLabel\}/)
    expect(rulesTabSrc).not.toContain('>{rule.judge.operator}<')
  })
})

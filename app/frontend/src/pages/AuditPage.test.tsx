// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AUDIT_FAILED_OUTCOMES, countFailed, isFailedOutcome } from '@/lib/auditFilters'
import { filterLabelsFor } from '@/lib/filtersI18n'
import { setLang, translate } from '@/lib/i18n'
import { auditCopy } from '@/locales/audit'
import { DEFAULT_FILTER_LABELS, filterPickerCascaderLabels, resolveFilterLabels } from '@/components/reui/filters/filters-i18n'
import { AuditPage, OutcomeBadge } from '@/pages/AuditPage'

vi.mock('@/components/shell/page-header', () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}))

beforeEach(() => setLang('zh'))
afterEach(() => setLang('zh'))

/* M-19：写入方用的是 "fail" 和 "failure"，从来没有 "error"。 */
describe('audit failed outcomes', () => {
  it('counts every failure spelling the writers use', () => {
    expect([...AUDIT_FAILED_OUTCOMES]).toEqual(['fail', 'failure'])
    expect(
      countFailed([
        { key: 'success', count: 40 },
        { key: 'fail', count: 3 },
        { key: 'failure', count: 2 },
      ]),
    ).toBe(5)
    expect(countFailed(undefined)).toBe(0)
  })

  it('treats "failure" as a failure in the badge, not as unknown', () => {
    expect(isFailedOutcome('failure')).toBe(true)
    expect(isFailedOutcome('FAIL')).toBe(true)
    expect(isFailedOutcome('success')).toBe(false)
    const html = renderToStaticMarkup(<OutcomeBadge outcome="failure" />)
    expect(html).toContain(translate(auditCopy, 'outcomeFail'))
    expect(html).not.toContain('—')
  })
})

/* L-32：表头说人话；筛选弹层的读屏提示跟着界面语言。 */
describe('audit table copy', () => {
  it('column headers are localized, not raw field names', () => {
    const html = renderToStaticMarkup(<AuditPage />)
    for (const k of ['filterAction', 'filterOutcome', 'filterUser', 'filterIndex', 'colDuration'] as const) {
      expect(html).toContain(translate(auditCopy, k))
    }
    expect(html).not.toMatch(/>duration_ms</)
    expect(html).not.toMatch(/>outcome</)
  })

  it('filter field-picker keyboard hint is translated in zh', () => {
    const zh = filterLabelsFor('zh')
    expect(zh?.keyboardHint).toBeDefined()
    const hint = zh!.keyboardHint!('drill', 'ltr')
    expect(hint).not.toMatch(/Arrow key/)
    expect(hint).toContain('方向键')
    // English keeps the shipped default.
    expect(DEFAULT_FILTER_LABELS.keyboardHint('drill', 'ltr')).toMatch(/Right Arrow key/)
  })

  /* 复测 N-3：字段选择器的读屏播报（根层、展开、收起、层级）也要跟语言走。 */
  it('filter field-picker announcements are translated in zh', () => {
    const zh = filterPickerCascaderLabels(resolveFilterLabels(filterLabelsFor('zh')))
    const said = [
      zh.rootAnnouncement!(4),
      zh.expandedAnnouncement!('动作', 3),
      zh.collapsedAnnouncement!('动作'),
      zh.levelAnnouncement!('动作', 2, 3),
      zh.searchingAnnouncement!,
    ]
    for (const s of said) expect(s).not.toMatch(/Top level|\bitems?\b|expanded|collapsed|level \d|Searching/)
    expect(zh.rootAnnouncement!(4)).toContain('4 项')
    // English keeps the cascader's shipped wording.
    const en = filterPickerCascaderLabels(DEFAULT_FILTER_LABELS)
    expect(en.rootAnnouncement!(4)).toBe('Top level, 4 items')
  })
})

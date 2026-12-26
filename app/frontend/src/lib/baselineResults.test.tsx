// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BaselineResultsTable } from '@/components/baseline/BaselineResultsTable'
import { Select } from '@/components/baseline/BaselineRulesTab'
import type { BaselineResult } from '@/lib/api'
import { BASELINE_RESULTS_LIMIT, baselineRowKey, resultsCoverage } from '@/lib/baselineResults'
import { setLang } from '@/lib/i18n'
import { severityLabel } from '@/lib/severity'

beforeEach(() => setLang('en'))
afterEach(() => setLang('zh'))

const row = (over: Partial<BaselineResult> = {}): BaselineResult => ({
  run_id: 'r1',
  rule_id: 'ssh-root',
  title: 'No root SSH',
  category: 'access',
  severity: 'high',
  host: 'web-01',
  verdict: 'fail',
  actual: 'yes',
  expected: 'no',
  checked_at: '2026-11-22T00:00:00Z',
  ...over,
})

/* M-18：取满上限就是被截断了，要明说。 */
describe('resultsCoverage', () => {
  const summary = { pass: 4000, fail: 2500, error: 0, manual_review: 0 }

  it('asks the backend for its cap, not 2000', () => {
    expect(BASELINE_RESULTS_LIMIT).toBe(5000)
  })

  it('flags a full page as truncated and reports the run total', () => {
    expect(resultsCoverage(BASELINE_RESULTS_LIMIT, summary)).toEqual({
      truncated: true, loaded: 5000, total: 6500,
    })
  })

  it('a partial page is the whole run', () => {
    expect(resultsCoverage(120, { pass: 100, fail: 20, error: 0, manual_review: 0 }).truncated).toBe(false)
    expect(resultsCoverage(0, null)).toEqual({ truncated: false, loaded: 0, total: 0 })
  })
})

/* L-26：同一主机同一规则出现两次，key 也不能撞。 */
describe('baselineRowKey', () => {
  it('is unique for duplicate host + rule pairs', () => {
    const rows = [row(), row()]
    const keys = rows.map(baselineRowKey)
    expect(new Set(keys).size).toBe(2)
  })
})

/* L-27：严重度列和规则下拉显示本地化文案，不是原始 low / high。 */
describe('baseline severity labels', () => {
  it('results table shows the localized severity', () => {
    const html = renderToStaticMarkup(<BaselineResultsTable results={[row({ severity: 'low' })]} />)
    expect(html).toContain(`>${severityLabel('low')}<`)
    expect(severityLabel('low')).not.toBe('low')
    expect(html).not.toContain('>low<')
  })

  it('rule editor dropdown renders the localized label for the value', () => {
    const html = renderToStaticMarkup(
      <Select value="high" onChange={() => {}} options={['low', 'medium', 'high', 'critical']} render={severityLabel} />,
    )
    expect(html).toContain(severityLabel('high'))
    expect(html).not.toContain('>high<')
  })
})

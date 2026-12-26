// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { ExplainContent } from '@/components/ExplainLogDialog'
import { detailKindKey, recordTitle } from '@/lib/analysisFollowUp'
import { setLang } from '@/lib/i18n'

/*
 * 审计 H-8：「结果解读」记录的详情抽屉是空的，标题还写着「告警调查」。
 */

beforeEach(() => setLang('zh'))
afterEach(() => setLang('zh'))

describe('结果解读记录的详情', () => {
  it('类型名有自己的一档', () => {
    expect(detailKindKey('result_explain')).toBe('detailResultExplain')
    expect(detailKindKey('triage')).toBe('detailTriage')
    expect(detailKindKey('investigation')).toBe('detailInvestigation')
    expect(recordTitle({ kind: 'result_explain', title: '' })).toBe('结果解读')
  })

  it('正文用解读弹窗同一个组件画出来（payload 和接口返回同形）', () => {
    const html = renderToStaticMarkup(
      <ExplainContent data={{ summary: '过去 24 小时 3 个 IP 暴力破解 root', indicators: ['10.0.0.9'] }} />,
    )
    expect(html).toContain('过去 24 小时 3 个 IP 暴力破解 root')
    expect(html).toContain('10.0.0.9')
  })

  it('抽屉渲染 result_explain 分支，标题按 kind 取', () => {
    const src = readFileSync(fileURLToPath(new URL('./AnalysisRecords.tsx', import.meta.url)), 'utf-8')
    expect(src).toContain("rec.kind === 'result_explain' && (")
    expect(src).toContain('t(detailKindKey(rec.kind))')
  })
})

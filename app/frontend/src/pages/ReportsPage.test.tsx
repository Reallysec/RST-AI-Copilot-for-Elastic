// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { setLang } from '@/lib/i18n'

const me = vi.hoisted(() => ({ current: null as null | { role: string | null; is_admin: boolean } }))

vi.mock('@/lib/auth', async (orig) => ({
  ...(await orig<typeof import('@/lib/auth')>()),
  useMe: () => me.current,
}))

import { BaselineCard, PeriodSelector, STICKY_BAR_CLASS } from './ReportsPage'

afterEach(() => setLang('zh'))

function renderSelector() {
  return renderToStaticMarkup(
    <PeriodSelector
      active="daily"
      loading={false}
      range={null}
      onPick={() => {}}
      onPickRange={() => {}}
      onRegenerate={() => {}}
    />,
  )
}

describe('report generation gate (M-11)', () => {
  it('analyst：日报/周报/月报、自定义、重新生成全部按 admin 闸住', () => {
    me.current = { role: 'analyst', is_admin: false }
    const html = renderSelector()
    // 三段周期 + 重新生成
    expect([...html.matchAll(/data-gated="admin"/g)].length).toBe(4)
    // 「自定义」那一段（时间范围触发器）也是 aria-disabled（它没有 data-gated，单独数）
    expect([...html.matchAll(/aria-disabled="true"/g)].length).toBe(5)
  })

  it('admin：都能点', () => {
    me.current = { role: 'admin', is_admin: true }
    const html = renderSelector()
    expect(html).not.toContain('data-gated')
    expect(html).not.toContain('aria-disabled="true"')
  })
})

describe('sticky period bar (L-15)', () => {
  it('负边距和外壳内容区的内边距一样宽，不多出 2px 横向滚动', () => {
    const shell = readFileSync(resolve(__dirname, '../components/AppShell.tsx'), 'utf8')
    const pad = /flex min-w-0 flex-1 flex-col gap-4 p-(\d+(?:\.\d+)?)/.exec(shell)?.[1]
    expect(pad).toBeDefined()
    expect(STICKY_BAR_CLASS).toContain(`-mx-${pad} `)
    expect(STICKY_BAR_CLASS).toContain(` px-${pad} `)
  })
})

describe('BaselineCard (L-17)', () => {
  it('判定和严重度按界面语言显示，不打 manual_review / high 这种原始 key', () => {
    setLang('en')
    me.current = { role: 'admin', is_admin: true }
    const html = renderToStaticMarkup(
      <BaselineCard
        baseline={{
          run_at: '2026-11-21T00:00:00Z',
          pass_rate: 80,
          by_verdict: { pass: 8, manual_review: 2 },
          top_fails: [{ rule_id: 'R-1', host: 'web-01', severity: 'high' }],
        }}
      />,
    )
    expect(html).not.toContain('>manual_review<')
    expect(html).not.toContain('>high<')
  })
})

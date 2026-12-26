// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/*
 * 检测规则页的写操作闸（审计 M-9）和两处细节（L-12）。
 *
 * 「存为规则」和删除写的是团队共享的 `detection_rule`，只读账号后端回 403。
 * 界面上原来是两颗普通按钮：viewer 看得见、点得动、点完才报错。
 */

const me = vi.hoisted(() => ({ current: null as null | { role: string | null; is_admin: boolean } }))

vi.mock('@/lib/auth', async (orig) => ({
  ...(await orig<typeof import('@/lib/auth')>()),
  useMe: () => me.current,
}))

import { RuleCard, SavedRuleRow } from './DetectionRulePage'

const result = {
  rule: { name: 'Brute force', type: 'query', query: 'event.outcome:failure', severity: 'high' },
  explanation: '',
  confidence: 'high',
  rule_type: 'query',
}

const rec = {
  id: '1',
  question: 'q',
  index: 'logs-*',
  created_at: '2026-11-22T00:00:00Z',
  result,
}

/** 渲染结果里带 `data-gated` 的那颗按钮的文字 / aria-label。 */
function gatedButtons(html: string): string[] {
  return [...html.matchAll(/<button[^>]*data-gated="write"[^>]*>([\s\S]*?)<\/button>/g)].map(
    (m) => m[0],
  )
}

describe('DetectionRulePage write gate (M-9)', () => {
  beforeEach(() => {
    me.current = null
  })

  it('viewer: 「存为规则」是 aria-disabled 的闸门按钮', () => {
    me.current = { role: 'viewer', is_admin: false }
    const html = renderToStaticMarkup(<RuleCard result={result} onSave={() => {}} />)
    const gated = gatedButtons(html)
    expect(gated).toHaveLength(1)
    expect(gated[0]).toContain('aria-disabled="true"')
  })

  it('analyst: 「存为规则」可用', () => {
    me.current = { role: 'analyst', is_admin: false }
    const html = renderToStaticMarkup(<RuleCard result={result} onSave={() => {}} />)
    expect(gatedButtons(html)).toHaveLength(0)
  })

  it('viewer: 已保存规则那一行的删除按钮被闸住', () => {
    me.current = { role: 'viewer', is_admin: false }
    const html = renderToStaticMarkup(<SavedRuleRow rec={rec} onLoad={() => {}} onDelete={() => {}} />)
    const gated = gatedButtons(html)
    expect(gated).toHaveLength(1)
    expect(gated[0]).toContain('aria-disabled="true"')
  })

  it('analyst: 删除按钮可用', () => {
    me.current = { role: 'analyst', is_admin: false }
    const html = renderToStaticMarkup(<SavedRuleRow rec={rec} onLoad={() => {}} onDelete={() => {}} />)
    expect(gatedButtons(html)).toHaveLength(0)
  })
})

describe('DetectionRulePage confirm + copy (L-12)', () => {
  const src = readFileSync(resolve(__dirname, 'DetectionRulePage.tsx'), 'utf8')

  it('删除确认不再用 window.confirm，改走 AlertDialog', () => {
    expect(src).not.toMatch(/window\.confirm/)
    expect(src).toMatch(/<AlertDialog\b/)
  })

  it('复制失败不再被空 catch 吞掉', () => {
    expect(src).not.toMatch(/navigator\.clipboard\.writeText/)
    expect(src).not.toMatch(/catch\s*\{\s*\/\/\s*ignore/)
  })
})

describe('DetectionRulePage confidence label (M-3)', () => {
  it('shows the localized confidence level, not the raw "high"', () => {
    me.current = { role: 'analyst', is_admin: false }
    const html = renderToStaticMarkup(<RuleCard result={result} onSave={() => {}} />)
    expect(html).not.toMatch(/[:：]\s*high\b/)
  })
})

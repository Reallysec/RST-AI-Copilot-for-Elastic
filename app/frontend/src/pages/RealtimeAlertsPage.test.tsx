// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { alertsCopy } from '@/locales/alerts'

/*
 * 实时告警的批量处置条（审计 H-9）。
 *
 * 行内的处置下拉早就走了 write 闸，批量那三颗按钮却是普通 Button：viewer 勾两条、
 * 点「标记已处置」，本地把告警藏了、toast 说「已标记」，后端其实回的 403。
 */

const me = vi.hoisted(() => ({ current: null as null | { role: string | null; is_admin: boolean } }))

vi.mock('@/lib/auth', async (orig) => ({
  ...(await orig<typeof import('@/lib/auth')>()),
  useMe: () => me.current,
}))

import { BatchDispoBar } from './RealtimeAlertsPage'

function gated(html: string): number {
  return [...html.matchAll(/data-gated="write"/g)].length
}

describe('BatchDispoBar write gate (H-9)', () => {
  it('viewer: 三颗处置按钮全部是 aria-disabled 的闸门按钮', () => {
    me.current = { role: 'viewer', is_admin: false }
    const html = renderToStaticMarkup(<BatchDispoBar count={2} onMark={() => {}} onClear={() => {}} />)
    expect(gated(html)).toBe(3)
    expect([...html.matchAll(/aria-disabled="true"/g)].length).toBe(3)
  })

  it('analyst: 三颗都能点；「清除选择」从来不闸', () => {
    me.current = { role: 'analyst', is_admin: false }
    const html = renderToStaticMarkup(<BatchDispoBar count={2} onMark={() => {}} onClear={() => {}} />)
    expect(gated(html)).toBe(0)
  })
})

describe('overview range tabs (L-16)', () => {
  it('英文档位短写，390px 宽也放得下四个', () => {
    const en = alertsCopy.en
    for (const k of ['range1h', 'range6h', 'range24h', 'range7d'] as const) {
      expect(en[k].length).toBeLessThanOrEqual(3)
    }
  })
})

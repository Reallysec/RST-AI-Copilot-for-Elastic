// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { describe, expect, it } from 'vitest'

import type { TriageStatus } from '@/lib/triageStatus'
import { copyAndReport, newlyEscalated } from './triageActions'

describe('newlyEscalated (M-8 批量升级只问一次)', () => {
  const cs = [{ cluster_id: 'a' }, { cluster_id: 'b' }, { cluster_id: 'c' }]
  const prev: Record<string, TriageStatus> = { a: 'open', b: 'escalated', c: 'handled' }

  it('一批里刚变成升级的聚类一次交出来，已经是升级的不再推', () => {
    expect(newlyEscalated(cs, (c) => prev[c.cluster_id], 'escalated').map((c) => c.cluster_id)).toEqual([
      'a',
      'c',
    ])
  })

  it('不是升级就没有要推的', () => {
    expect(newlyEscalated(cs, (c) => prev[c.cluster_id], 'handled')).toEqual([])
  })
})

describe('copyAndReport (L-11 复制失败不能显示勾号)', () => {
  it('复制被拒 → false', async () => {
    expect(await copyAndReport('x', () => Promise.reject(new Error('denied')))).toBe(false)
  })

  it('复制成功 → true', async () => {
    let got = ''
    expect(
      await copyAndReport('user=root', async (s) => {
        got = s
      }),
    ).toBe(true)
    expect(got).toBe('user=root')
  })
})

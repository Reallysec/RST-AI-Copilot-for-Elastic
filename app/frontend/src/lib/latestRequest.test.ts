// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { describe, expect, it } from 'vitest'

import { runLatest } from '@/lib/latestRequest'

/* 审计 L-9：分析记录页连打关键词时空态闪一下 —— 先发的请求回来把 loading 关掉了。 */
describe('runLatest', () => {
  it('被顶掉的请求既不落结果，也不收尾（不关 loading）', async () => {
    const counter = { current: 0 }
    const log: string[] = []
    let releaseSlow!: (v: string) => void
    const slow = runLatest(counter, () => new Promise<string>((r) => (releaseSlow = r)), {
      onOk: (v) => log.push(`ok:${v}`),
      onError: () => log.push('err'),
      onSettled: () => log.push('settled:slow'),
    })
    const fast = runLatest(counter, async () => 'admin', {
      onOk: (v) => log.push(`ok:${v}`),
      onError: () => log.push('err'),
      onSettled: () => log.push('settled:fast'),
    })
    await fast
    releaseSlow('ad')
    await slow
    expect(log).toEqual(['ok:admin', 'settled:fast'])
  })

  it('最新的那次出错时报错并收尾', async () => {
    const counter = { current: 0 }
    const log: string[] = []
    await runLatest(counter, () => Promise.reject(new Error('boom')), {
      onOk: () => log.push('ok'),
      onError: (e) => log.push((e as Error).message),
      onSettled: () => log.push('settled'),
    })
    expect(log).toEqual(['boom', 'settled'])
  })
})

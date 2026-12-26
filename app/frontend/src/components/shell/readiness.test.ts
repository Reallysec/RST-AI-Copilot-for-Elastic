// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { afterEach, describe, expect, it, vi } from 'vitest'

import { watchReadiness, type Readiness } from './readiness'

/* 2026-11-22 UI 审计 M-25：ES 未就绪横幅只在启动时检查一次，修好后不消失。 */
describe('watchReadiness', () => {
  afterEach(() => vi.useRealTimers())

  it('没就绪时隔一段再探，就绪后回调并停止', async () => {
    vi.useFakeTimers()
    const answers: Readiness[] = [
      { ready: false, configured: true },
      { ready: true, configured: true },
    ]
    const check = vi.fn(async () => answers.shift() ?? { ready: true, configured: true })
    const seen: boolean[] = []
    watchReadiness(check, (r) => seen.push(r.ready), 1000)

    await vi.advanceTimersByTimeAsync(0)
    expect(seen).toEqual([false])
    await vi.advanceTimersByTimeAsync(1000)
    expect(seen).toEqual([false, true])
    await vi.advanceTimersByTimeAsync(5000)
    expect(check).toHaveBeenCalledTimes(2)   // 就绪之后不再轮询
  })

  it('请求失败不回调，下一轮再试；停掉之后不再探', async () => {
    vi.useFakeTimers()
    const check = vi.fn()
      .mockRejectedValueOnce(new Error('gateway down'))
      .mockResolvedValue({ ready: false, configured: true })
    const onResult = vi.fn()
    const stop = watchReadiness(check, onResult, 1000)
    await vi.advanceTimersByTimeAsync(0)
    expect(onResult).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1000)
    expect(onResult).toHaveBeenCalledTimes(1)
    stop()
    await vi.advanceTimersByTimeAsync(5000)
    expect(check).toHaveBeenCalledTimes(2)
  })
})

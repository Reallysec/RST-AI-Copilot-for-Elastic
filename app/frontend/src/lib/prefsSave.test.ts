// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { beforeEach, describe, expect, it, vi } from 'vitest'

/* 连改两次偏好时，服务端最后留下的必须是后一次：PUT 一个接一个发，不能并发。 */

const puts: { value: unknown; resolve: () => void; reject: () => void }[] = []
vi.mock('@/lib/api', () => ({
  api: {
    statePut: (_kind: string, _key: string, value: unknown) =>
      new Promise<void>((resolve, reject) =>
        puts.push({ value: JSON.parse(JSON.stringify(value)), resolve, reject: () => reject(new Error('500')) }),
      ),
  },
}))
vi.mock('@/lib/syncHealth', () => ({ markSyncOk: () => {}, markSyncFailed: () => {} }))

const store = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
})

const { savePref } = await import('./prefs')
const flush = () => new Promise((r) => setTimeout(r, 0))

describe('savePref', () => {
  beforeEach(() => {
    puts.length = 0
    store.clear()
  })

  it('waits for the in-flight PUT, then sends the latest prefs once', async () => {
    savePref({ lang: 'en' })
    savePref({ lang: 'zh' })
    savePref({ pageSize: 50 })
    expect(puts).toHaveLength(1)
    expect(puts[0].value).toMatchObject({ lang: 'en' })

    puts[0].resolve()
    await flush()
    expect(puts).toHaveLength(2)
    expect(puts[1].value).toMatchObject({ lang: 'zh', pageSize: 50 })

    puts[1].resolve()
    await flush()
    expect(puts).toHaveLength(2)
  })

  it('keeps sending after a failed PUT', async () => {
    savePref({ lang: 'en' })
    savePref({ lang: 'zh' })
    puts[0].reject()
    await flush()
    expect(puts[1].value).toMatchObject({ lang: 'zh' })
    puts[1].resolve()
    await flush()
  })
})

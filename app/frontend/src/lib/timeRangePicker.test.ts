// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { describe, expect, it } from 'vitest'

import { calendarLocale, draftFromValue, normalizeHHmm, toHHmm } from './timeRangePicker'

describe('draftFromValue (M-15)', () => {
  const now = new Date(2026, 10, 22, 12, 0).getTime()

  it('每次按当前值算：自定义区间原样带回', () => {
    const since = new Date(2026, 10, 20, 21, 47)
    const until = new Date(2026, 10, 20, 22, 15)
    const d = draftFromValue({ kind: 'custom', since: since.toISOString(), until: until.toISOString() }, now)
    expect(d.from.getTime()).toBe(since.getTime())
    expect(d.to.getTime()).toBe(until.getTime())
    expect(d.fromTime).toBe('21:47')
    expect(d.toTime).toBe('22:15')
  })

  it('换了值再算，结果跟着换（原来只在挂载时算一次）', () => {
    const a = draftFromValue({ kind: 'custom', since: new Date(2026, 0, 1, 8, 0).toISOString() }, now)
    const b = draftFromValue({ kind: 'custom', since: new Date(2026, 5, 1, 9, 30).toISOString() }, now)
    expect(a.fromTime).toBe('08:00')
    expect(b.fromTime).toBe('09:30')
    expect(a.from.getMonth()).not.toBe(b.from.getMonth())
  })

  it('全部时间：给近 1 小时', () => {
    const d = draftFromValue({ kind: 'all' }, now)
    expect(d.to.getTime()).toBe(now)
    expect(now - d.from.getTime()).toBe(3600_000)
  })
})

describe('time inputs + calendar locale (L-13)', () => {
  it('时间统一 24 小时制', () => {
    expect(toHHmm(new Date(2026, 0, 1, 1, 57))).toBe('01:57')
    expect(toHHmm(new Date(2026, 0, 1, 13, 5))).toBe('13:05')
  })

  it('normalizeHHmm 认 9:5 / 0905 / 09:05，不认 25:00 和 am/pm', () => {
    expect(normalizeHHmm('9:5')).toBe('09:05')
    expect(normalizeHHmm('0905')).toBe('09:05')
    expect(normalizeHHmm(' 21:47 ')).toBe('21:47')
    expect(normalizeHHmm('25:00')).toBeNull()
    expect(normalizeHHmm('12:60')).toBeNull()
    expect(normalizeHHmm('01:57 am')).toBeNull()
    expect(normalizeHHmm('')).toBeNull()
  })

  it('日历的月份、星期名跟界面语言', () => {
    expect(calendarLocale('zh').code).toBe('zh-CN')
    expect(calendarLocale('en').code).toBe('en-US')
    expect(calendarLocale('zh').localize.month(4)).toBe('五月')
  })
})

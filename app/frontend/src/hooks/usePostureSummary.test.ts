// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { describe, expect, it } from 'vitest'

import { baselineState, loadState, urgentBadgeState, type Loadable, type Stats } from './usePostureSummary'

/*
 * 审计 M-14：加载中和出错时，态势 KPI / 首页概览显示的值是误导性的 ——
 * 加载中显示「读不出来」或「从未巡检」，高危卡没数据时亮绿色「清零」，
 * 最近告警接口出错时说「窗口内没有告警」。
 */

const loading = <T,>(): Loadable<T> => ({ data: null, error: null, loaded: false })
const failed = <T,>(): Loadable<T> => ({ data: null, error: 'boom', loaded: true })
const ok = <T,>(data: T): Loadable<T> => ({ data, error: null, loaded: true })

const stats = (by: Stats['by_severity']): Stats => ({ total: 0, by_severity: by, by_rule: [], over_time: [] })

describe('loadState', () => {
  it('加载中 / 出错 / 已取到 三态分开', () => {
    expect(loadState(loading())).toBe('loading')
    expect(loadState(failed())).toBe('error')
    expect(loadState(ok([]))).toBe('ready')
  })
})

describe('urgentBadgeState', () => {
  it('还没取到统计时不说「无高危」', () => {
    expect(urgentBadgeState(loading())).toBe('loading')
  })
  it('统计取不到时也不说「无高危」', () => {
    expect(urgentBadgeState(failed())).toBe('error')
  })
  it('取到了才按数说话', () => {
    expect(urgentBadgeState(ok(stats([{ key: 'low', count: 4 }])))).toBe('clear')
    expect(urgentBadgeState(ok(stats([{ key: 'critical', count: 1 }])))).toBe('urgent')
  })
})

describe('baselineState', () => {
  it('加载中不是「从未巡检」', () => {
    expect(baselineState(loading())).toBe('loading')
  })
  it('取回来是 null 才是从未巡检；取不到是 error', () => {
    expect(baselineState(ok(null))).toBe('never')
    expect(baselineState(failed())).toBe('error')
    expect(baselineState(ok(3))).toBe('value')
  })
})

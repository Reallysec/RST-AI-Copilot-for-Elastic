// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { afterEach, describe, expect, it } from 'vitest'

import { setLang } from './i18n'
import {
  entitySubtitle, patrolView, periodLabel, providerColumns, providerStatus, providerStatusLabel, regenerateRequest,
  reportLicenseTag,
} from './reportsView'

afterEach(() => setLang('zh'))

describe('regenerateRequest (M-12)', () => {
  it('重试带上自定义区间（原来 generate(period) 把它丢了）', () => {
    const range = { kind: 'custom' as const, since: '2026-11-21T13:47:00Z', until: '2026-11-21T14:15:00Z' }
    expect(regenerateRequest('daily', range)).toEqual({ period: 'daily', range })
  })
  it('没有自定义区间时只按周期', () => {
    expect(regenerateRequest('weekly', null)).toEqual({ period: 'weekly', range: undefined })
  })
  it('还没选过周期时不发请求', () => {
    expect(regenerateRequest(null, null)).toBeNull()
  })
})

describe('periodLabel (L-14)', () => {
  it('巡检历史的周期按界面语言显示，不直接打 daily / weekly', () => {
    setLang('zh')
    expect(periodLabel('daily')).toBe('日报')
    expect(periodLabel('weekly')).toBe('周报')
    setLang('en')
    expect(periodLabel('monthly')).toBe('Monthly')
  })
  it('不认识的原样返回', () => {
    expect(periodLabel('hourly')).toBe('hourly')
  })
})

describe('patrolView (L-18)', () => {
  const base = { isAdmin: true, loading: false, error: null, items: [] as unknown[] }
  it('接口失败显示错误，不显示「暂无巡检报告」', () => {
    expect(patrolView({ ...base, error: 'boom' })).toBe('error')
  })
  it('其余几态', () => {
    expect(patrolView({ ...base, isAdmin: false, error: 'x' })).toBe('adminOnly')
    expect(patrolView({ ...base, loading: true })).toBe('loading')
    expect(patrolView(base)).toBe('empty')
    expect(patrolView({ ...base, items: [{}] })).toBe('list')
  })
})

describe('provider table (L-17)', () => {
  it('表头和状态跟着界面语言，不是硬编码英文', () => {
    setLang('zh')
    const zh = providerColumns()
    expect(zh).not.toContain('MODEL')
    expect(zh).not.toContain('CONSEC FAIL')
    expect(zh).toContain('模型')
    expect(providerStatusLabel('healthy')).toBe('正常')
    setLang('en')
    expect(providerStatusLabel('failing')).toBe('Failing')
  })
  it('状态判定', () => {
    expect(providerStatus({ enabled: false, consec_failures: 3 })).toBe('disabled')
    expect(providerStatus({ enabled: true, consec_failures: 1 })).toBe('failing')
    expect(providerStatus({ enabled: true })).toBe('healthy')
  })
})

/* 复测 N-6：报告头部 `license · valid`、Top 实体副标题里的 `critical` 都是原始值。 */
describe('report raw values (N-6)', () => {
  it('license tag is localized', () => {
    setLang('zh')
    expect(reportLicenseTag('valid')).toBe('许可 · 有效')
    setLang('en')
    expect(reportLicenseTag('valid')).toMatch(/^License · /)
    expect(reportLicenseTag('valid')).not.toContain('valid ')
    expect(reportLicenseTag('valid')).not.toMatch(/· valid$/)
    expect(reportLicenseTag('weird_state')).toBe('License · weird_state')
  })
  it('entity criticality uses the severity words', () => {
    setLang('zh')
    expect(entitySubtitle({ field: 'host.name', criticality: 'critical', owner: '张三' })).toBe('host.name · 严重 · 张三')
    expect(entitySubtitle({ field: 'user.name', criticality: null, owner: null })).toBe('user.name')
    setLang('en')
    expect(entitySubtitle({ field: 'host.name', criticality: 'critical', owner: null })).toBe('host.name · Critical')
  })
})

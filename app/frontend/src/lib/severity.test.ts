// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { afterEach, describe, expect, it } from 'vitest'
import { setLang } from './i18n'
import { SEVERITY_FILL, severityFill, severityLabel, severitySlices } from './severity'

afterEach(() => setLang('zh'))

describe('severityLabel', () => {
  it('五个已知档位跟着界面语言走', () => {
    setLang('zh')
    expect(severityLabel('critical')).toBe('严重')
    expect(severityLabel('high')).toBe('高')
    expect(severityLabel('medium')).toBe('中')
    expect(severityLabel('low')).toBe('低')
    expect(severityLabel('info')).toBe('提示')

    setLang('en')
    expect(severityLabel('critical')).toBe('Critical')
    expect(severityLabel('info')).toBe('Info')
  })

  it('大小写不敏感 —— 后端有些地方回的是 HIGH', () => {
    setLang('zh')
    expect(severityLabel('HIGH')).toBe('高')
  })

  it('不认识的档位原样返回，不吞成空白', () => {
    expect(severityLabel('bizarre')).toBe('bizarre')
  })

  it('空值给一个占位符而不是 undefined', () => {
    expect(severityLabel(null)).toBe('—')
    expect(severityLabel(undefined)).toBe('—')
    expect(severityLabel('')).toBe('—')
  })
})

describe('severity fill (L-21)', () => {
  it('五档都有语义色，informational 按 info，不认识的给中性灰而不是调色板', () => {
    expect(severityFill('critical')).toBe(SEVERITY_FILL.critical)
    expect(severityFill('HIGH')).toBe(SEVERITY_FILL.high)
    expect(severityFill('informational')).toBe(SEVERITY_FILL.info)
    expect(severityFill('weird')).toBe('var(--color-muted-foreground)')
    for (const v of Object.values(SEVERITY_FILL)) expect(v).not.toMatch(/chart-/)
  })

  it('critical 和 high 都在红色那一档，和 SeverityBadge 一致（不再是深色模式下变白的前景色）', () => {
    expect(SEVERITY_FILL.critical).toContain('--color-destructive')
    expect(SEVERITY_FILL.high).toContain('--color-destructive')
    expect(SEVERITY_FILL.critical).not.toBe(SEVERITY_FILL.high)
  })

  it('severitySlices：三张环形图共用，按严重度从高到低、去掉 0、每片都带颜色', () => {
    const out = severitySlices([
      { key: 'low', count: 3 },
      { key: 'critical', count: 1 },
      { key: 'medium', count: 0 },
      { key: 'high', count: 2 },
    ])
    expect(out.map((s) => s.key)).toEqual(['critical', 'high', 'low'])
    expect(out.every((s) => s.color === severityFill(s.key))).toBe(true)
  })
})

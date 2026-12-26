// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { describe, expect, it } from 'vitest'

import { clampTimeout, editTimeout } from './providers-state'
import providersSrc from './ProvidersCard.tsx?raw'

/* 2026-11-22 UI 审计 L-34：超时可以填负数。 */
describe('clampTimeout', () => {
  it('负数、零、超上限都夹回 1–300', () => {
    expect(clampTimeout(-5)).toBe(1)
    expect(clampTimeout('-5')).toBe(1)
    expect(clampTimeout(9999)).toBe(300)
    expect(clampTimeout(0)).toBe(30)
  })
  it('空 / 非数字回默认 30，小数取整', () => {
    expect(clampTimeout('')).toBe(30)
    expect(clampTimeout('abc')).toBe(30)
    expect(clampTimeout(12.6)).toBe(13)
    expect(clampTimeout(45)).toBe(45)
  })
})

/* L-34 另一半：删除确认用项目里的 AlertDialog，不用原生 window.confirm。 */
it('ProvidersCard 不再调 window.confirm', () => {
  expect(providersSrc).not.toMatch(/window\.confirm\(/)
  expect(providersSrc).toContain('<AlertDialog ')
})

/* 2026-11-22 复测 N-2：清空后输入 60 变成 3060→300。编辑时不夹值，失焦才夹。 */
describe('editTimeout', () => {
  it('清空后重新输入 60，失焦得到 60 而不是 300', () => {
    let v = editTimeout('')
    expect(v).toBe('')
    v = editTimeout(v + '6')
    v = editTimeout(v + '0')
    expect(v).toBe('60')
    expect(clampTimeout(v)).toBe(60)
  })
  it('只留数字，最多三位；空串失焦回 30', () => {
    expect(editTimeout('-5')).toBe('5')
    expect(editTimeout('12a')).toBe('12')
    expect(editTimeout('99999')).toBe('999')
    expect(clampTimeout(editTimeout(''))).toBe(30)
    expect(clampTimeout(editTimeout('999'))).toBe(300)
  })
  it('超时框 onChange 不夹值，onBlur 才夹（无 jsdom，只能读源码确认接线）', () => {
    expect(providersSrc).toMatch(/onChange=\{\(e\) => onPatch\(\{ timeout_s: editTimeout\(e\.target\.value\) \}\)\}/)
    expect(providersSrc).toMatch(/onBlur=\{\(e\) => onPatch\(\{ timeout_s: clampTimeout\(e\.target\.value\) \}\)\}/)
  })
})

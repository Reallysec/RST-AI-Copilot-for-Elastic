// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/*
 * 审计 L-22：`<Button render={<Link …/>}>` 渲染出来的是 <a>，Base UI 的 Button
 * 默认以为自己是原生 <button>，每次进页面都在控制台报 nativeButton 错误。
 * 这类按钮必须带 `nativeButton={false}`。
 */
describe('PosturePage link buttons (L-22)', () => {
  it('每个 render={<Link> 的 Button 都声明了 nativeButton={false}', () => {
    const src = readFileSync(resolve(__dirname, 'PosturePage.tsx'), 'utf8')
    const buttons = [...src.matchAll(/<Button\b[^>]*?render=\{<Link[\s\S]*?\/>\}/g)].map((m) => m[0])
    expect(buttons.length).toBeGreaterThan(0)
    for (const b of buttons) expect(b).toContain('nativeButton={false}')
  })
})

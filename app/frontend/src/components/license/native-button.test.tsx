// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { describe, expect, it } from 'vitest'

/*
 * 2026-11-22 复测 N-5：`<Button render={<Link/>}>` 没写 nativeButton={false}，
 * Base UI 以为自己是原生 <button>，控制台报错，并给 <a> 塞上 type="button"。
 */
describe('link buttons declare nativeButton={false}', () => {
  // 横幅（许可 / ES 未就绪）靠运行时事件才出现，SSR 渲染不出来；只能扫源码兜住全站。
  it('no <Button render={<Link|<a>} anywhere in src misses the flag', () => {
    const files = import.meta.glob('/src/**/*.tsx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
    const missing: string[] = []
    for (const [path, src] of Object.entries(files)) {
      if (path.includes('.test.')) continue
      for (const m of src.matchAll(/<Button\b/g)) {
        const tag = openingTag(src, m.index)
        if (/render=\{\s*<(Link|a|NavLink)\b/.test(tag) && !tag.includes('nativeButton={false}')) {
          missing.push(`${path}:${src.slice(0, m.index).split('\n').length}`)
        }
      }
    }
    expect(missing).toEqual([])
  })
})

/** The JSX opening tag starting at `start`: ends at the first `>` outside braces and comments. */
function openingTag(src: string, start: number): string {
  let depth = 0
  for (let i = start + 1; i < src.length; i++) {
    const ch = src[i]
    if (depth === 0 && src.startsWith('//', i)) i = src.indexOf('\n', i)
    else if (src.startsWith('/*', i)) i = src.indexOf('*/', i) + 1
    else if (ch === '{') depth++
    else if (ch === '}') depth--
    else if (ch === '>' && depth === 0 && src[i - 1] !== '=') return src.slice(start, i + 1)
  }
  return src.slice(start)
}

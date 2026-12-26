// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'

import { buildIndexOptions } from '@/lib/indexOptions'
import { setLang, translate } from '@/lib/i18n'
import { componentsCopy } from '@/locales/components'

afterEach(() => setLang('zh'))

const base = { listboxId: 'lb', scopeValue: 'a,b', freeText: '', showFreeText: false, names: ['a', 'b'] }

describe('buildIndexOptions (L-5 「自动」键盘选不到)', () => {
  it('「自动」在可导航选项里，排第一', () => {
    const opts = buildIndexOptions({ ...base, allowAuto: true })
    expect(opts[0]).toEqual({ id: 'lb-opt-auto', value: '' })
    expect(opts.map((o) => o.value)).toEqual(['', 'a,b', 'a', 'b'])
  })

  it('输了过滤词就不出现（Enter 要落在第一条匹配上）；没开 allowAuto 也不出现', () => {
    expect(
      buildIndexOptions({ ...base, allowAuto: true, scopeValue: '', freeText: 'a', names: ['a'] })[0].value,
    ).toBe('a')
    expect(buildIndexOptions({ ...base, allowAuto: false })[0].value).toBe('a,b')
  })
})

describe('L-5 / L-6 硬编码英文', () => {
  const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf-8')

  it('IndexCombobox 的 "docs" / "USE"、DslPreview 的 "STREAMING" 走文案表', () => {
    const combo = read('../components/IndexCombobox.tsx')
    const dsl = read('../components/DslPreview.tsx')
    expect(combo).not.toContain('} docs')
    expect(combo).not.toContain('>USE<')
    expect(dsl).not.toMatch(/^\s*STREAMING\s*$/m)
    setLang('zh')
    expect(translate(componentsCopy, 'nDocs', { n: 3 })).toBe('3 条')
    expect(translate(componentsCopy, 'dslStreaming')).toBe('生成中')
    setLang('en')
    expect(translate(componentsCopy, 'useFreeText')).toBe('Use')
  })

  it('L-6 DslPreview 复制失败不再 catch {} 吞掉', () => {
    const dsl = read('../components/DslPreview.tsx')
    expect(dsl).not.toContain('// ignore')
    expect(dsl).toContain('setCopyErr(')
  })
})

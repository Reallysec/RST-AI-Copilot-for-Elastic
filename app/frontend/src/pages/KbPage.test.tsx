// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { setLang, translate } from '@/lib/i18n'
import { kbCopy } from '@/locales/kb'
import { KbPage } from '@/pages/KbPage'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// The page header reads the router; this test is about the tabs below it.
vi.mock('@/components/shell/page-header', () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}))

beforeEach(() => setLang('en'))
afterEach(() => setLang('zh'))

/* L-23 */
describe('KbPage', () => {
  it('keeps the search tab mounted so switching tabs does not drop its results', () => {
    const html = renderToStaticMarkup(<KbPage />)
    // The docs tab is the active one; the search box must still be in the tree.
    expect(html).toContain(translate(kbCopy, 'searchPlaceholder'))
  })

  it('has no window.confirm and no hard-coded "Embedding…" label', () => {
    const src = readFileSync(fileURLToPath(new URL('./KbPage.tsx', import.meta.url)), 'utf-8')
    expect(src).not.toContain('window.confirm')
    expect(src).not.toContain("'Embedding…'")
    setLang('zh')
    expect(translate(kbCopy, 'embedding')).not.toBe('Embedding…')
    setLang('en')
    expect(translate(kbCopy, 'embedding')).toBe('Embedding…')
  })
})

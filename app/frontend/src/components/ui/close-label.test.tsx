import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'

import { setLang } from '@/lib/i18n'
import { CloseLabel } from './dialog'
import dialogSrc from './dialog.tsx?raw'
import sheetSrc from './sheet.tsx?raw'

/* 2026-11-22 UI 审计 M-27：Dialog / Sheet 关闭按钮的读屏文本固定是英文 "Close"。 */
describe('CloseLabel', () => {
  afterEach(() => setLang('zh'))

  it('跟界面语言走', () => {
    setLang('zh')
    expect(renderToStaticMarkup(<CloseLabel />)).toBe('关闭')
    setLang('en')
    expect(renderToStaticMarkup(<CloseLabel />)).toBe('Close')
  })

  it('dialog / sheet 里不再有写死的英文关闭文字', () => {
    for (const src of [dialogSrc, sheetSrc]) {
      expect(src).not.toMatch(/sr-only">Close</)
      expect(src).not.toMatch(/^\s*Close\s*$/m)
    }
  })
})

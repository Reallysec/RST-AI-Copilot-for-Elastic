// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { setLang, translate } from '@/lib/i18n'
import { commonCopy } from '@/locales/common'
import { dialogsCopy } from '@/locales/dialogs'

/*
 * 调查弹窗（审计 H-7 / L-7 / L-8）。弹窗本身是 portal，node 里画不出来；处置那一块
 * 单独导出了，直接画。
 */

const me = vi.hoisted(() => ({ current: null as null | { role: string | null; is_admin: boolean } }))

vi.mock('@/lib/auth', async (orig) => ({
  ...(await orig<typeof import('@/lib/auth')>()),
  useMe: () => me.current,
}))

const { InvestigationNextSteps } = await import('./InvestigationDialog')

const noop = () => {}
const render = (extra: { dispoWarn?: string | null } = {}) =>
  renderToStaticMarkup(
    <InvestigationNextSteps
      dispo={null}
      onChangeDispo={noop}
      onToDetectionRule={noop}
      onNotify={noop}
      notifyState="idle"
      notifyMsg={null}
      {...extra}
    />,
  )

beforeEach(() => setLang('zh'))
afterEach(() => {
  me.current = null
  setLang('zh')
})

describe('InvestigationNextSteps (H-7 只读账号改处置)', () => {
  it('viewer：处置按钮 aria-disabled，并说出原因', () => {
    me.current = { role: 'viewer', is_admin: false }
    const html = render()
    expect(html).toContain('aria-disabled="true"')
    expect(html).toContain('data-gated="write"')
    expect(html).toContain(translate(commonCopy, 'readOnlyRole'))
  })

  it('analyst：处置按钮正常', () => {
    me.current = { role: 'analyst', is_admin: false }
    const html = render()
    expect(html).not.toContain('data-gated="write"')
  })

  it('处置没写到服务器时说出来，而不是装作已处置', () => {
    me.current = { role: 'analyst', is_admin: false }
    const msg = translate(dialogsCopy, 'invDispoNotSynced')
    expect(render({ dispoWarn: msg })).toContain(msg)
  })
})

describe('InvestigationDialog source', () => {
  const src = readFileSync(fileURLToPath(new URL('./InvestigationDialog.tsx', import.meta.url)), 'utf-8')

  it('L-8 不用 window.confirm', () => {
    expect(src).not.toContain('window.confirm')
  })

  it('L-7 调查 effect 的依赖里没有 t（切语言不重跑整轮调查）', () => {
    expect(src).toContain('}, [open, alertDoc, index, windowMinutes, reqKey])')
  })
})

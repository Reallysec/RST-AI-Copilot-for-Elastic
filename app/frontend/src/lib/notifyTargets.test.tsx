// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { setLang, translate } from '@/lib/i18n'
import {
  canResend, chatTargetBadge, deliveriesView, keepSingleSelection, resendNeedsConfirm,
} from '@/lib/notifyTargets'
import { notifyCopy } from '@/locales/notify'
import { NotifyPage } from '@/pages/NotifyPage'

/* 页签跟着 `?tab=` 走；这里没有 RouterProvider，给一个空 search。 */
vi.mock('@/routes/_app/notify', () => ({
  Route: { useSearch: () => ({}), useNavigate: () => () => {} },
}))

vi.mock('@/components/shell/page-header', () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}))

beforeEach(() => setLang('en'))
afterEach(() => setLang('zh'))

/* M-20：再点一次已选项不该把渠道 / 加密方式悄悄换掉。 */
describe('keepSingleSelection', () => {
  it('keeps the current value when the group reports a deselect', () => {
    expect(keepSingleSelection([], 'email')).toBe('email')
    expect(keepSingleSelection([], 'ssl')).toBe('ssl')
  })

  it('takes the newly picked value', () => {
    expect(keepSingleSelection(['slack'], 'email')).toBe('slack')
  })
})

/* L-29：不带签名的渠道徽标说的是 webhook，不是密钥。 */
describe('chatTargetBadge', () => {
  it('unsigned channels report the webhook', () => {
    expect(chatTargetBadge({ webhook_set: true, secret_set: false }, false)).toEqual({
      key: 'webhookSet', tone: 'success-light',
    })
    expect(chatTargetBadge({ webhook_set: false, secret_set: false }, false).key).toBe('badgeNoWebhook')
    expect(translate(notifyCopy, 'webhookSet')).not.toBe(translate(notifyCopy, 'secretSet'))
  })

  it('signed channels report the signing secret', () => {
    expect(chatTargetBadge({ webhook_set: true, secret_set: true }, true).key).toBe('secretSet')
    expect(chatTargetBadge({ webhook_set: true, secret_set: false }, true).key).toBe('badgeNoSecret')
  })
})

/* L-30：已送达的重投要先确认。 */
describe('resend rules', () => {
  it('asks before resending a delivered message', () => {
    expect(resendNeedsConfirm('sent')).toBe(true)
    expect(resendNeedsConfirm('dead')).toBe(false)
    expect(resendNeedsConfirm('failed')).toBe(false)
  })

  it('never offers resend for queued or in-flight deliveries', () => {
    expect(canResend('queued')).toBe(false)
    expect(canResend('sending')).toBe(false)
    expect(canResend('sent')).toBe(true)
  })
})

/* L-28：加载失败是错误，不是空列表。 */
describe('deliveriesView', () => {
  it('shows an error when loading failed', () => {
    expect(deliveriesView({ loading: false, loadError: 'boom', items: null })).toBe('error')
  })

  it('distinguishes loading, empty and list', () => {
    expect(deliveriesView({ loading: true, loadError: null, items: null })).toBe('loading')
    expect(deliveriesView({ loading: false, loadError: null, items: [] })).toBe('empty')
    expect(deliveriesView({ loading: false, loadError: null, items: [{}] })).toBe('list')
  })
})

/* L-31：五个标签在窄屏放不下时，标签条自己横向滚，不撑破页面。 */
describe('NotifyPage tab strip', () => {
  it('scrolls inside its own width', () => {
    const html = renderToStaticMarkup(<NotifyPage />)
    const list = html.match(/<div[^>]*data-slot="tabs-list"[^>]*>/)?.[0] ?? ''
    expect(list).toContain('max-w-full')
    expect(list).toContain('overflow-x-auto')
  })
})

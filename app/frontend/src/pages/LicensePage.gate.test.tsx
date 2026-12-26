// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

/*
 * 2026-11-22 UI 审计 M-23：激活、上传、撤销都是 require_admin，非管理员以前点得动，
 * 点了必然 403。现在它们走 GatedButton：对非管理员 aria-disabled + 说明原因。
 */
const me = vi.hoisted(() => ({
  value: { authenticated: true, login_enabled: true, sso_enabled: false, is_admin: false, role: 'viewer', multi_user: true, user: null } as Record<string, unknown>,
}))
vi.mock('@/lib/auth', () => ({ useMe: () => me.value }))

const { ActivateCard, ActivatedCard } = await import('./LicensePage')

const noop = () => {}
const activate = () => renderToStaticMarkup(
  <ActivateCard keyText="LIC-123" setKeyText={noop} onActivate={noop} onUpload={noop} submitting={false} error={null} mode="online" />,
)
const activated = () => renderToStaticMarkup(
  <ActivatedCard
    state={{ status: 'valid', features: [] } as never}
    deactivate={{ confirming: false, busy: false, onConfirm: noop, onToggle: noop }}
  />,
)

describe('license 写按钮对非管理员上闸', () => {
  it('viewer：激活、上传、撤销都是 aria-disabled', () => {
    me.value = { ...me.value, is_admin: false, role: 'viewer' }
    expect((activate().match(/data-gated="admin"/g) ?? []).length).toBe(2)
    expect(activated()).toContain('data-gated="admin"')
  })

  it('管理员：不上闸', () => {
    me.value = { ...me.value, is_admin: true, role: 'admin' }
    expect(activate()).not.toContain('data-gated')
    expect(activated()).not.toContain('data-gated')
  })
})

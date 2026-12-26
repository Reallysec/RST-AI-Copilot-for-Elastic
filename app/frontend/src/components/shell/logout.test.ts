// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { describe, expect, it } from 'vitest'

import { logoutAction } from './logout'

/* 2026-11-22 UI 审计 L-37：SSO 部署下没有退出入口，logout_url 没人用。 */
describe('logoutAction', () => {
  const base = { authenticated: true, login_enabled: false, sso_enabled: false, logout_url: '/oauth2/sign_out' }

  it('密码登录走会话登出', () => {
    expect(logoutAction({ ...base, login_enabled: true })).toEqual({ kind: 'session' })
  })

  it('SSO 部署走 logout_url', () => {
    expect(logoutAction({ ...base, sso_enabled: true })).toEqual({ kind: 'sso', url: '/oauth2/sign_out' })
  })

  it('没登录、或者既不是密码登录也不是 SSO，不出退出项', () => {
    expect(logoutAction({ ...base, authenticated: false, sso_enabled: true })).toBeNull()
    expect(logoutAction(base)).toBeNull()
    expect(logoutAction(null)).toBeNull()
    expect(logoutAction({ ...base, sso_enabled: true, logout_url: '' })).toBeNull()
  })
})

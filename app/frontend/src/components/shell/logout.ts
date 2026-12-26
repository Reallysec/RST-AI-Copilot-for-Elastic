// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import type { MeResponse } from '@/lib/auth'

/*
 * 头像菜单里的「退出」怎么退（2026-11-22 UI 审计 L-37）。
 *
 * - 密码登录：POST /api/auth/logout 清掉会话，再整页回登录页。
 * - SSO：会话在前面的代理（oauth2-proxy）手里，网关清不掉 —— 只能把浏览器送去
 *   `/api/me` 给的 `logout_url`。以前这个字段全站没人读，SSO 部署下菜单里干脆
 *   没有「退出」。
 * - 其余（Basic Auth、演示模式、没登录）：没有可退的东西，不出这一项。
 */
export type LogoutAction = { kind: 'session' } | { kind: 'sso'; url: string }

export function logoutAction(
  me: Pick<MeResponse, 'authenticated' | 'login_enabled' | 'sso_enabled' | 'logout_url'> | null,
): LogoutAction | null {
  if (!me?.authenticated) return null
  if (me.login_enabled) return { kind: 'session' }
  if (me.sso_enabled && me.logout_url) return { kind: 'sso', url: me.logout_url }
  return null
}

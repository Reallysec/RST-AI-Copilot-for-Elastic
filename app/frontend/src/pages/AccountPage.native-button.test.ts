// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { expect, it } from 'vitest'

import accountSrc from './AccountPage.tsx?raw'

/*
 * 2026-11-22 UI 审计 L-22（个人资料 / 偏好设置部分）：页签渲染成 <Link>（<a>），
 * 没告诉 Base UI 它不是原生 button，每次进页面控制台都报 nativeButton 错误。
 * 每个 render={<Link…/>} 的触发器都要带 nativeButton={false}。
 */
it('AccountPage 里渲染成 Link 的触发器都声明了 nativeButton={false}', () => {
  const links = accountSrc.match(/render=\{<Link\b/g) ?? []
  const flags = accountSrc.match(/nativeButton=\{false\}/g) ?? []
  expect(links.length).toBeGreaterThan(0)
  expect(flags.length).toBe(links.length)
})

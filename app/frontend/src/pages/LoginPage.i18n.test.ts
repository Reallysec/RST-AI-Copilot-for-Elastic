// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { describe, expect, it } from 'vitest'

import { loginCopy } from '@/locales/login'
import loginSrc from './LoginPage.tsx?raw'

/* 2026-11-22 UI 审计 L-38：登录页两处 aria-label 硬编码英文；找回密码弹窗对终端用户写着 docs/DEPLOYMENT.md。 */
describe('登录页文案', () => {
  it('主题切换、显示密码的 aria-label 走 i18n', () => {
    expect(loginSrc).not.toMatch(/aria-label=\{dark \? 'light' : 'dark'\}/)
    expect(loginSrc).not.toMatch(/aria-label=\{showPassword \? 'hide' : 'show'\}/)
    for (const k of ['themeToLight', 'themeToDark', 'showPassword', 'hidePassword'] as const) {
      expect(loginCopy.zh[k]).toBeTruthy()
      expect(loginCopy.en[k]).toBeTruthy()
    }
  })

  it('不对终端用户提仓库里的文件路径', () => {
    for (const lang of ['zh', 'en'] as const) {
      for (const v of Object.values(loginCopy[lang])) expect(v).not.toMatch(/docs\/[A-Z_]+\.md/)
    }
  })
})

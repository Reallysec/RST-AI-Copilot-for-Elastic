// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
/*
 * <html lang> 要跟界面语言一致：index.html 写死 zh-CN，英文浏览器第一次打开时
 * 不能还是 zh-CN（读屏会用中文语音读英文）。走真实网关；要求这个账号没有存过
 * 界面语言偏好（存了的话以偏好为准，浏览器语言不起作用）。
 */
import { test, expect } from '@playwright/test'
import { isMobile } from './_shared'

test.beforeEach(({}, info) => {
  test.skip(isMobile(info), '仅桌面端')
})

test.describe('英文浏览器', () => {
  test.use({ locale: 'en-US' })
  test('第一次打开就标成英文', async ({ page }) => {
    await page.goto('/v2/', { waitUntil: 'domcontentloaded' })
    await expect(page.getByPlaceholder(/Ask in one sentence/)).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  })
})

test.describe('中文浏览器', () => {
  test.use({ locale: 'zh-CN' })
  test('保持标成中文', async ({ page }) => {
    await page.goto('/v2/', { waitUntil: 'domcontentloaded' })
    await expect(page.getByPlaceholder(/用一句话问/)).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
  })
})

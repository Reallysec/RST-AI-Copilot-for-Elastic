// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
/*
 * 试用入口。AI-Copilot 系列各产品放在同一处、同一个样子：
 *   - 升级弹窗里「到官网申请试用」这一行就是外链，新标签页打开官网的试用页；
 *     打开弹窗时焦点在主操作「导入许可」上，不在外链上。
 *   - 未激活时许可页的在线页签上有一张「申请 14 天试用」卡片，链到同一个地址。
 * 走真实网关；许可页那条要求这套部署还没激活（开发栈默认如此）。
 */
import { test, expect } from '@playwright/test'
import { isMobile } from './_shared'

const TRIAL_URL = 'https://reallysec.com/products/elastic-ai-copilot/trial'

test.beforeEach(({}, info) => {
  test.skip(isMobile(info), '仅桌面端')
})

test('升级弹窗的试用行链到官网试用页，焦点在「导入许可」', async ({ page }, testInfo) => {
  await page.goto('/v2/', { waitUntil: 'domcontentloaded' })
  await expect(page.getByPlaceholder(/用一句话问/)).toBeVisible()

  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent('rst:upgrade-needed', { detail: { feature: 'sso_oidc' } }))
  })
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  const trial = dialog.getByRole('link', { name: /到官网申请试用/ })
  await expect(trial).toHaveAttribute('href', TRIAL_URL)
  await expect(trial).toHaveAttribute('target', '_blank')
  await expect(dialog.getByRole('button', { name: '导入许可' })).toBeFocused()
  await expect(dialog.getByRole('button', { name: '联系销售' })).toHaveAttribute('href', 'https://reallysec.com/contact')
  await page.screenshot({ path: `e2e/shots/trial-upgrade-dialog-${testInfo.project.name}.png` })
})

test('未激活时许可页有试用卡片，链到同一个地址', async ({ page }, testInfo) => {
  const status = await (await page.request.get('/api/license/status')).json()
  test.skip(status?.status && status.status !== 'unactivated', `这套部署的许可状态是 ${status?.status}，不显示试用卡片`)

  await page.goto('/v2/license', { waitUntil: 'domcontentloaded' })
  const card = page.getByTestId('license-trial-link')
  await expect(card).toHaveAttribute('href', TRIAL_URL)
  await expect(card).toHaveAttribute('target', '_blank')
  await expect(page.getByText('申请 14 天试用')).toBeVisible()
  await page.screenshot({ path: `e2e/shots/trial-license-card-${testInfo.project.name}.png`, fullPage: true })
})

test('不含企业版模块的构建：许可页没有激活、试用和指纹', async ({ page }, testInfo) => {
  let askedFingerprint = false
  page.on('request', (r) => { if (r.url().includes('/api/license/host-fingerprint')) askedFingerprint = true })
  await page.route('**/api/license/status', async (route) => {
    const body = await (await route.fetch()).json()
    await route.fulfill({ json: { ...body, status: 'unactivated', edition: 'community', can_activate: false } })
  })
  await page.goto('/v2/license', { waitUntil: 'domcontentloaded' })
  await expect(page.getByTestId('license-current')).toContainText('不含企业版功能')
  await expect(page.getByTestId('license-activate')).toHaveCount(0)
  await expect(page.getByTestId('license-trial-link')).toHaveCount(0)
  expect(askedFingerprint).toBe(false)
  await page.screenshot({ path: `e2e/shots/license-no-ee-${testInfo.project.name}.png`, fullPage: true })
})

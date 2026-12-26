// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { expect, test, type Route } from '@playwright/test'

/*
 * 首页示例问题的「让 AI 再想几个角度」，不依赖 ES 和真模型：/api 全部由这里替身。
 * 每点一次都要花一次 AI 额度，所以结果要留得住，也不能同时发两个请求。
 */

const ME = {
  authenticated: true, login_enabled: true, sso_enabled: false, is_admin: true, role: 'admin',
  multi_user: false, user: { username: 'admin', roles: ['admin'], source: 'local' },
  app_version: '1.3.0',
}

function json(route: Route, body: unknown) {
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
}

test('suggested angles survive switching cards, and only one request runs at a time', async ({ page }) => {
  let requests = 0
  let release = () => {}
  const held = new Promise<void>((resolve) => { release = resolve })

  await page.addInitScript(() => {
    localStorage.setItem('rst.uiPrefs', JSON.stringify({ lang: 'zh', updatedAt: Date.now() }))
  })
  await page.route((url) => url.pathname.startsWith('/api/') || url.pathname === '/readyz', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/readyz') return json(route, { ready: true, configured: true })
    if (path === '/api/me') return json(route, ME)
    if (path === '/api/license/status') return json(route, { status: 'valid', edition: 'enterprise', entitled: {} })
    if (path.startsWith('/api/indices')) return json(route, { indices: [] })
    if (path.startsWith('/api/conversations')) return json(route, { conversations: [] })
    if (path === '/api/suggest-angles') {
      requests += 1
      await held
      const body = `data: ${JSON.stringify({ type: 'angle', text: '替身角度甲' })}\n\n`
      return route.fulfill({ status: 200, contentType: 'text/event-stream', body })
    }
    // 概览等其余接口与这条用例无关，按加载失败处理。
    return route.fulfill({ status: 404, contentType: 'application/json', body: '{"detail":"not stubbed"}' })
  })

  await page.goto('/v2/')
  const first = page.locator('main button[aria-expanded]').filter({ hasText: '有人在攻击我们吗？' })
  const second = page.locator('main button[aria-expanded]').filter({ hasText: '现在环境有没有异常？' })
  const more = page.getByRole('button', { name: /让 AI 再想几个角度|在想…/ })
  const angle = page.getByRole('button', { name: /替身角度甲/ })

  await first.click()
  await more.click()
  await expect.poll(() => requests).toBe(1)

  // 还在想的时候切到别的卡片：不能再发一个。
  await second.click()
  await expect(second).toHaveAttribute('aria-expanded', 'true')
  await expect(more).toBeDisabled()

  // 结果记在发起的那个问题上，不串到当前打开的卡片。
  release()
  await expect(more).toBeEnabled()
  await expect(angle).toHaveCount(0)

  await first.click()
  await expect(angle).toBeVisible()
  await first.click()
  await expect(angle).toHaveCount(0)
  await first.click()
  await expect(angle).toBeVisible()
  expect(requests).toBe(1)
})

test('a draft from the starter card lands in the composer once', async ({ page }) => {
  await page.goto('/v2/')
  const input = page.locator('#copilot-composer')
  await page.locator('main button[aria-expanded]').filter({ hasText: '有人在攻击我们吗？' }).click()
  await page.getByRole('button', { name: '都不是我想问的，自己写一句…' }).click()
  await expect(input).toHaveValue('有人在攻击我们吗？')
  await expect(input).toBeFocused()

  // 清空后开新会话，旧草稿不能再冒出来。
  await input.fill('')
  await page.getByRole('button', { name: '新会话', exact: true }).last().click()
  await expect(input).toHaveValue('')
})

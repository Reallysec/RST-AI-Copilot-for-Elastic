// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
/*
 * 核心旅程的失败恢复：没配大模型时提问。
 *
 * 走真实网关（不 mock /api/generate/stream）。本环境没有模型供应商，所以
 * 网关会回 llm_not_configured。断言的是业务结果，不是转圈：
 *   - 错误说的是「去配置模型」，不是「LLM streaming failed」
 *   - 不提供「换成全部日志重新生成」（换索引治不好这件事）
 *   - 配置入口能打开 AI 配置
 *   - 刷新后从最近会话再打开，问题和恢复动作还在
 */
import { test, expect } from '@playwright/test'
import { isMobile } from './_shared'

test('未配置模型时，提问指向配置入口，刷新后仍可恢复', async ({ page }, testInfo) => {
  // 窄屏下最近会话收在侧栏后面，「上次失败」那一步点不到；桌面跑一次就够。
  test.skip(isMobile(testInfo), '仅桌面端')
  // 这条只在没配模型的部署上成立；配了模型的环境归 06-core-llm 管，两条互斥。
  const llm = await page.request.get('/api/llm/providers').then((r) => r.json())
  const providers: { enabled?: boolean }[] = llm?.providers ?? []
  test.skip(
    providers.some((p) => p.enabled !== false),
    '这套部署已配置模型供应商，走不到 llm_not_configured',
  )

  const question = `登录失败审计 ${Date.now()}`

  await page.goto('/v2/', { waitUntil: 'domcontentloaded' })
  await page.getByPlaceholder(/用一句话问/).fill(question)
  await page.getByRole('button', { name: /发送/ }).click()

  await expect(page.getByLabel('我').getByText(question)).toBeVisible()
  const alert = page.getByRole('alert')
  await expect(alert.getByText('还没有配置大模型')).toBeVisible()
  await expect(alert.getByText('LLM streaming failed')).toHaveCount(0)
  await expect(alert.getByRole('button', { name: '换成全部日志重新生成' })).toHaveCount(0)
  await expect(alert.getByRole('link', { name: '去配置模型' })).toBeVisible()
  await expect(alert.getByRole('button', { name: '重试' })).toBeVisible()
  const shot = testInfo.project.name
  // 跟其他 spec 一样落在 e2e/shots/（已 gitignore）。不要写死本机才有的目录，
  // 否则开发机和 CI 上截图一步就会把通过的用例打红。
  await page.screenshot({
    path: `e2e/shots/llm-not-configured-error-${shot}.png`,
    fullPage: true,
  })

  await Promise.all([
    page.waitForURL(/\/ai-settings/),
    alert.getByRole('link', { name: '去配置模型' }).click(),
  ])
  await expect(page.getByRole('heading', { name: 'AI 配置' })).toBeVisible()

  await page.getByRole('link', { name: 'RST AI Copilot for Elastic' }).click()
  await expect(page).toHaveURL(/\/v2\/?$/)
  await page
    .getByRole('button', { name: question })
    .filter({ hasText: '上次失败' })
    .click()
  await expect(page.getByLabel('我').getByText(question)).toBeVisible()
  const reopened = page.getByRole('alert')
  await expect(reopened.getByText('还没有配置大模型')).toBeVisible()
  await expect(reopened.getByRole('link', { name: '去配置模型' })).toBeVisible()
  await expect(reopened.getByRole('button', { name: '换成全部日志重新生成' })).toHaveCount(0)
  await page.screenshot({
    path: `e2e/shots/llm-not-configured-reopened-${shot}.png`,
    fullPage: true,
  })
})

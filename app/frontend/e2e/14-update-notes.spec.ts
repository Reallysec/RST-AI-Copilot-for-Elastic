// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { expect, test, type Page } from '@playwright/test'

/*
 * 更新说明、更新记录、升级后的提示。更新记录由宿主机脚本写，测试环境里没有，所以
 * 这几个接口用固定数据代替；后端怎么拼出这些数据见 test_release_history.py。
 */
const note = (version: string) => ({
  version,
  published_at: '2027-01-02T00:00:00Z',
  notes_zh: `### 升级前请注意\n- 先备份 ${version}\n\n### 新增\n- 新功能 ${version} <img src=x>`,
  notes_en: `### Before you upgrade\n- Back up ${version}\n\n### New\n- Feature ${version} <img src=x>`,
})
const record = (id: string, from: string, to: string, extra = {}) => ({
  id, action: 'install', state: 'succeeded', version_from: from, version_to: to, version_now: to,
  started_at: '2027-01-02T08:00:00Z', finished_at: '2027-01-02T08:01:00Z', operator: 'ops',
  method: 'online', message: '', notes: [note(to)], ...extra,
})

async function mock(page: Page, notes: object, notice: object | null = null) {
  let current = notice
  await page.route('**/api/admin/release/status', (r) => r.fulfill({ json: {
    running_version: '1.3.0', updater_version: 1, staged_version: '1.4.0', artifacts: [], staged_at: null,
    available: null, checked: true,
    updater: { available: true, updater_version: '1', heartbeat_at: null, pending: false, job: null, log: null },
  } }))
  await page.route('**/api/admin/release/notes', (r) => r.fulfill({ json: {
    running_version: '1.3.0', pending: null, history: [], recent: [], ...notes,
  } }))
  await page.route('**/api/admin/release/notice', (r) => r.fulfill({ json: { notice: current } }))
  await page.route('**/api/admin/release/notice/dismiss', (r) => { current = null; return r.fulfill({ json: { ok: true } }) })
}

test('更新前列出中间每个版本，确认窗口带「升级前请注意」', async ({ page }) => {
  await mock(page, { pending: { version_from: '1.3.0', version_to: '1.4.0', notes: [note('1.4.0'), note('1.3.1')] } })
  await page.goto('/v2/settings')
  const card = page.getByTestId('release-notes')
  await expect(card.getByText(/新功能 1\.4\.0|Feature 1\.4\.0/)).toBeVisible()
  await expect(card.getByText(/新功能 1\.3\.1|Feature 1\.3\.1/)).toBeAttached()
  await expect(card.locator('img')).toHaveCount(0)
  await page.getByTestId('update-primary').click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog).toContainText('1.3.0')
  await expect(dialog.getByTestId('release-before').getByText(/先备份|Back up/)).toHaveCount(2)
})

test('取不到说明时明说，仍然可以更新', async ({ page }) => {
  await mock(page, { pending: { version_from: '1.3.0', version_to: '1.4.0', notes: [] } })
  await page.goto('/v2/settings')
  await page.getByTestId('update-primary').click()
  const dialog = page.getByRole('alertdialog')
  await expect(dialog.getByText(/没有取到更新说明|not available/)).toBeVisible()
  await expect(dialog.getByRole('button', { name: /开始升级|Start update/ })).toBeEnabled()
})

test('说明还没取回时不说「没有取到」', async ({ page }) => {
  await mock(page, {})
  let release = () => {}
  const gate = new Promise<void>((r) => { release = r })
  await page.route('**/api/admin/release/notes', async (r) => {
    await gate
    await r.fulfill({ json: { running_version: '1.3.0', history: [], recent: [],
      pending: { version_from: '1.3.0', version_to: '1.4.0', notes: [note('1.4.0')] } } })
  })
  await page.goto('/v2/settings')
  await expect(page.getByTestId('update-primary')).toBeEnabled()
  await expect(page.getByText(/没有取到更新说明|not available/)).toHaveCount(0)
  await page.getByTestId('update-primary').click()
  const ok = page.getByRole('alertdialog').getByRole('button').last()
  await expect(ok).toBeDisabled()
  release()
  await expect(ok).toBeEnabled()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('release-notes').getByText(/新功能 1\.4\.0|Feature 1\.4\.0/)).toBeVisible()
})

test('更新记录只有最近一次展开，失败的写明原因和当前版本', async ({ page }) => {
  await mock(page, { history: [
    record('3', '1.3.0', '1.4.0', { state: 'rolled_back', version_now: '1.3.0', message: 'health check failed' }),
    record('2', '1.2.31', '1.3.0', { method: 'offline', message: 'not healthy within 90 s' }),
    record('1', '1.2.30', '1.2.31', { method: 'cli' }),
  ] })
  await page.goto('/v2/settings')
  const rows = page.getByTestId('update-record')
  await expect(rows).toHaveCount(3)
  await expect(rows.nth(0)).toContainText('health check failed')
  await expect(rows.nth(0).locator('dl')).toContainText('1.3.0')
  await expect(rows.nth(1).locator('dl')).toHaveCount(0)
  await rows.nth(1).getByRole('button').click()
  await expect(rows.nth(1).locator('dl')).toContainText(/离线包|Offline bundle/)
  await expect(rows.nth(1).locator('dl')).toContainText(/(备注|Note)not healthy within 90 s/)
  await expect(page.getByRole('link', { name: /查看全部版本|View all versions/ }).or(page.getByRole('button', { name: /查看全部版本|View all versions/ })))
    .toHaveAttribute('href', 'https://github.com/Reallysec/RST-AI-Copilot-for-Elastic/releases')
})

test('升级后的提示点「知道了」之后不再出现', async ({ page }) => {
  await mock(page, {}, { version_from: '1.2.31', version_to: '1.3.0', notes: [note('1.3.0')] })
  await page.goto('/v2/settings')
  const notice = page.getByTestId('update-notice')
  await expect(notice).toContainText('1.2.31')
  const dismissed = page.waitForRequest('**/api/admin/release/notice/dismiss')
  await notice.getByRole('button', { name: /知道了|Got it/ }).click()
  await dismissed
  await page.reload()
  await expect(page.getByTestId('update-primary')).toBeVisible()
  await expect(notice).toHaveCount(0)
})

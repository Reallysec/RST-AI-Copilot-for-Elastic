// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { setLang, translate } from '@/lib/i18n'
import { commonCopy } from '@/locales/common'
import { triageCopy } from '@/locales/triage'

/*
 * 批量分诊（审计 M-5 ~ M-8、L-10、L-11）。
 */

const me = vi.hoisted(() => ({ current: null as null | { role: string | null; is_admin: boolean } }))

vi.mock('@/lib/auth', async (orig) => ({
  ...(await orig<typeof import('@/lib/auth')>()),
  useMe: () => me.current,
}))

const { ClusterQueue } = await import('./ClusterQueue')

const cluster = {
  cluster_id: 'c1',
  rule_id: 'r1',
  subject_field: 'user.name',
  subject_value: 'root',
  count: 10,
  alert_ids: ['a1'],
  first_seen: null,
  last_seen: null,
  severity: 'high',
  priority_rank: 1,
  recommendation: 'x',
  is_likely_fp: false,
  fp_reason: '',
  attack_intent: 'brute force',
}

const noop = () => {}
const render = () =>
  renderToStaticMarkup(
    <ClusterQueue
      clusters={[cluster]}
      statuses={{}}
      compareIds={[]}
      onChangeStatus={noop}
      onToggleCompare={noop}
      onInvestigate={noop}
      emptyText="empty"
    />,
  )

beforeEach(() => setLang('zh'))
afterEach(() => {
  me.current = null
  setLang('zh')
})

describe('ClusterQueue (M-5 只读账号的写操作)', () => {
  it('viewer：处置下拉框禁用，并说出原因', () => {
    me.current = { role: 'viewer', is_admin: false }
    const html = render()
    expect(html).toContain('data-gated="write"')
    expect(html).toContain(translate(commonCopy, 'readOnlyRole'))
  })

  it('analyst：处置下拉框可用', () => {
    me.current = { role: 'analyst', is_admin: false }
    expect(render()).not.toContain('data-gated="write"')
  })
})

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf-8')

describe('分诊页源码', () => {
  const page = read('../../pages/TriagePage.tsx')
  const queue = read('./ClusterQueue.tsx')

  it('M-5 「保存本次分诊」和抽屉 / 批量条里的处置按钮都过权限闸', () => {
    expect(page).toMatch(/<GatedButton[^>]*onClick=\{\(\) => setSaveNote\(''\)\}/)
    expect(queue).not.toMatch(/<Button size="sm"[^>]*onClick=\{\(\) => bulk\(/)
    expect(queue).toMatch(/<GatedButton[\s\S]{0,400}onChangeStatus\(cluster, s\)/)
  })

  it('L-21b 严重度环形图用共享的 severityFill，不再自带一张 critical=前景色的表', () => {
    expect(page).not.toContain('SEV_FILL')
    expect(page).toContain('color: severityFill(sv)')
  })

  it('M-6 备注不用 window.prompt（取消 = 不保存）；M-8 不用 window.confirm', () => {
    expect(page).not.toContain('window.prompt')
    expect(page).not.toContain('window.confirm')
    expect(queue).toContain('onBulkChangeStatus(selected, next)')
  })

  it('M-7 「历史分诊」在页头（没跑过分诊也能载入），每次打开都重拉', () => {
    expect(page).toMatch(/actions=\{\s*<PastRuns/)
    expect(page).toContain('if (next) void load()')
  })

  it('L-10 数量后缀和 aria-label 不再硬编码英文；L-11 复制按结果给反馈', () => {
    expect(queue).not.toContain('} alerts ·')
    expect(queue).not.toContain('aria-label="close"')
    expect(queue).not.toContain('aria-label="copy"')
    expect(queue).not.toContain('navigator.clipboard?.writeText')
    expect(page).not.toContain('</strong> alerts')
    expect(page).not.toContain("?? '?'} clusters")
    setLang('en')
    expect(translate(triageCopy, 'alertsCount', { n: 10 })).toBe('10 alerts')
    setLang('zh')
    expect(translate(triageCopy, 'alertsCount', { n: 10 })).toBe('10 条告警')
    expect(translate(triageCopy, 'clustersCount', { n: 3 })).toBe('3 个聚类')
  })
})

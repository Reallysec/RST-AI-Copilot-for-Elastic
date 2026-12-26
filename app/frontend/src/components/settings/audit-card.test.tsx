// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

/*
 * 2026-11-22 UI 审计 M-26：审计转发是企业版功能，非企业版填好保存会成功，但后端
 * 不转发，界面上看不出没生效。现在没有 audit_forwarding 权益时在转发字段上面
 * 说清楚。
 */
const ent = vi.hoisted(() => ({ canForward: false }))
vi.mock('@/lib/entitlements', () => ({
  useEntitlements: () => ({ can: () => ent.canForward, ready: true, status: null, edition: null }),
  openUpgrade: () => {},
}))
vi.mock('@/hooks/useSettingsDraft', () => ({
  useSettingsDraft: () => ({
    draft: {
      'audit.enabled': 'true', 'audit.index': '', 'audit.syslog_url': '', 'audit.webhook_url': '',
      'audit.webhook_headers': '', 'audit.tls_verify': '',
    },
    patch: () => {}, dirty: false, loading: false, saving: false, error: null, save: async () => {}, revert: () => {},
  }),
}))

const { AuditCard } = await import('./audit-card')
const { settingsCopy } = await import('@/locales/settings')
const { setLang } = await import('@/lib/i18n')
setLang('zh')

describe('AuditCard 的企业版提示', () => {
  it('没有转发权益：出提示', () => {
    ent.canForward = false
    expect(renderToStaticMarkup(<AuditCard />)).toContain(settingsCopy.zh.auditForwardLocked)
  })

  it('有转发权益：不出', () => {
    ent.canForward = true
    expect(renderToStaticMarkup(<AuditCard />)).not.toContain(settingsCopy.zh.auditForwardLocked)
  })
})

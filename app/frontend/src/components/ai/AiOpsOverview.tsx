// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { HugeiconsIcon } from '@hugeicons/react'
import {
  Activity02Icon, AiBrain01Icon, AlertCircleIcon, Loading03Icon,
} from '@hugeicons/core-free-icons'

import { MetricGrid } from '@/components/metric-grid'
import { useT, uiLocale } from '@/lib/i18n'
import { commonCopy } from '@/locales/common'
import type { useAiOpsData } from '@/hooks/useAiOpsData'
import { aiSettingsCopy } from '@/locales/aiSettings'
import { toMs } from '@/lib/history'

/*
 * AI 运维概览的指标带。数据来自两处：
 *   `/api/llm/providers`  每个 provider 的 total_calls / total_failures /
 *                         consec_failures / last_ok_at / last_fail_at / last_error
 *   `/api/audit`          过去 24 小时的调用直方图、失败数、p50/p95 耗时
 *
 * 没有 token 用量：流式响应的 `usage` 拿到了但没写进审计。要画的话，得先给
 * `backend/audit.py` 的事件加 usage 字段，而且只对加完之后的数据生效。
 *
 * 故障转移链和调用活动图在 AiSettingsPage 里紧跟这一排，读同一份 useAiOpsData。
 */

export type Provider = {
  id: string
  model: string
  enabled: boolean
  tags?: string[]
  consec_failures?: number
  total_calls?: number
  total_failures?: number
  last_ok_at?: number | string | null
  last_fail_at?: number | string | null
  last_error?: string | null
}

export type AuditSummary = {
  over_time: Array<{ ts: string; count: number; failed: number }>
  duration_p50_ms: number | null
  duration_p95_ms: number | null
}

export function AiOpsOverview({ data }: { data: ReturnType<typeof useAiOpsData> }) {
  const t = useT(aiSettingsCopy)
  const c = useT(commonCopy)
  const { isAdmin, providers, summary, auditOff } = data

  if (!providers) {
    return (
      <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
        <HugeiconsIcon icon={Loading03Icon} strokeWidth={2} className="size-4 animate-spin" />
        {t('ovLoading')}
      </div>
    )
  }

  const enabled = providers.filter((p) => p.enabled)
  const calls = enabled.reduce((n, p) => n + (p.total_calls ?? 0), 0)
  const fails = enabled.reduce((n, p) => n + (p.total_failures ?? 0), 0)
  // 一次都没调用过时不写「100%」—— 那是「还没试过」，不是「全都成功」。
  const okRate = calls > 0 ? ((calls - fails) / calls) * 100 : null
  const failing = enabled.filter((p) => (p.consec_failures ?? 0) >= 1)

  const windowCalls = summary?.over_time.reduce((n, b) => n + b.count, 0) ?? 0
  const windowFailed = summary?.over_time.reduce((n, b) => n + b.failed, 0) ?? 0

  return (
    <MetricGrid
      cards={[
        {
          title: t('ovAvailability'),
          icon: <HugeiconsIcon icon={AiBrain01Icon} strokeWidth={2} aria-hidden="true" />,
          value: okRate == null ? '—' : okRate.toFixed(2),
          valueSuffix: okRate == null ? undefined : '%',
          tone: failing.length > 0 ? 'destructive' : undefined,
          badge:
            okRate == null
              ? { label: t('ovNoCallsYet'), tone: 'neutral' }
              : failing.length > 0
                ? { label: t('ovFailingN', { n: failing.length }), tone: 'destructive' }
                : { label: t('ovAllOk'), tone: 'success' },
          /* provider 的计数器随网关重启清零，旁边的「调用量」读审计索引、跨重启。
             口径放进问号，免得两格一个说「还没调用」一个说 291 次。 */
          info: t('ovEnabledOf', { enabled: enabled.length, total: providers.length }),
        },
        {
          title: t('ovCalls24h'),
          icon: <HugeiconsIcon icon={Activity02Icon} strokeWidth={2} aria-hidden="true" />,
          value: auditOff || !isAdmin ? '—' : windowCalls.toLocaleString(uiLocale()),
          badge: !isAdmin
            ? { label: c('adminOnlyShort'), tone: 'neutral' }
            : auditOff
              ? { label: t('ovAuditOff'), tone: 'neutral' }
              : windowFailed > 0
                ? { label: t('ovFailedN', { n: windowFailed }), tone: 'warning' }
                : { label: t('ovNoFailures'), tone: 'success' },
          // 看不到数时的原因和下一步要常驻；p95 在下面「调用活动」那张卡上。
          detail: !isAdmin ? c('adminOnlyView') : auditOff ? t('ovAuditOffDesc') : undefined,
          info: t('ovFromAudit'),
        },
        {
          title: t('ovTotalFailures'),
          icon: <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} aria-hidden="true" />,
          value: fails.toLocaleString(uiLocale()),
          valueSuffix: calls > 0 ? ` / ${calls.toLocaleString(uiLocale())}` : undefined,
          badge:
            failing.length > 0
              ? { label: t('ovHasConsecutive'), tone: 'destructive' }
              : { label: t('ovNoConsecutive'), tone: 'success' },
          info: t('ovTotalDesc'),
          detail: `${t('ovLastFailure')}: ${latestFailure(providers) ?? t('ovNoRecord')}`,
        },
      ]}
    />
  )
}

function latestFailure(providers: Provider[]): string | null {
  const stamps = providers
    .map((p) => toMs(p.last_fail_at))
    .filter((v): v is number => v != null)
    .sort((a, b) => a - b)
  if (stamps.length === 0) return null
  // 固定 MM-DD HH:mm，不走 toLocaleString —— 那个跟着浏览器语言走，
  // 同一台机器上会时而 "9/5/2026, 7:55:00 PM" 时而 "2026/9/5 19:55"。
  const d = new Date(stamps[stamps.length - 1])
  const p2 = (n: number) => String(n).padStart(2, '0')
  return `${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`
}

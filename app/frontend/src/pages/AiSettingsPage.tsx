// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { useMemo } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { Activity02Icon, AlertCircleIcon } from '@hugeicons/core-free-icons'

import { useT } from '@/lib/i18n'
import { aiSettingsCopy } from '@/locales/aiSettings'
import { AiOpsOverview } from '@/components/ai/AiOpsOverview'
import { useAiOpsData } from '@/hooks/useAiOpsData'
import { FailoverChain } from '@/components/ai/FailoverChain'
import { ProvidersCard } from '@/components/ai/ProvidersCard'
import { EmbeddingCard } from '@/components/ai/EmbeddingCard'
import { TrendCard, type TrendStat } from '@/components/charts/trend-card'
import { PageHeader } from '@/components/shell/page-header'

/*
 * AI 配置 — 模型接入、路由和 RAG 向量配置的总入口。
 *
 * 版式：指标卡一排 → 左「故障转移链」右「调用活动」
 * → 可编辑的路由表（ProvidersCard）→ Embedding。
 * 调用活动画的是调用 / 失败两条线：审计事件里没有 token 用量。
 */
export default function AiSettingsPage() {
  const t = useT(aiSettingsCopy)
  const data = useAiOpsData()
  const { summary, auditOff, isAdmin } = data

  const points = useMemo(
    () => (summary?.over_time ?? []).map((b) => ({ period: hourLabel(b.ts), value: b.count })),
    [summary],
  )
  const stats = useMemo<TrendStat[]>(() => {
    const calls = summary?.over_time.reduce((n, b) => n + b.count, 0) ?? 0
    const failed = summary?.over_time.reduce((n, b) => n + b.failed, 0) ?? 0
    // 调用次数和失败次数已在上面「调用量（24 小时）」卡里，这里只放那张卡没有的：
    // 失败率和 p95 耗时。
    const p95 = summary?.duration_p95_ms
    return [
      { id: 'fail-rate', label: t('actFailRate'),
        value: calls > 0 ? `${((failed / calls) * 100).toFixed(1)}%` : '—',
        icon: <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} aria-hidden="true" /> },
      // 没记到耗时不写 0：「没记」和「0 毫秒」是两个答案。
      { id: 'p95', label: t('ovP95'), value: p95 == null ? '—' : `${Math.round(p95)} ms`,
        icon: <HugeiconsIcon icon={Activity02Icon} strokeWidth={2} aria-hidden="true" /> },
    ]
  }, [summary, t])

  return (
    <div className="@container flex w-full flex-col gap-5">
      <PageHeader title={t('title')} />
      <section aria-label={t('secOverview')}>
        <AiOpsOverview data={data} />
      </section>
      <section aria-label={t('secChain')} className="grid auto-rows-fr items-stretch gap-5 @4xl:grid-cols-3">
        <div className="min-w-0">
          <FailoverChain providers={data.providers ?? []} />
        </div>
        <div className="min-w-0 @4xl:col-span-2">
          <TrendCard
            className="h-full min-w-0"
            title={t('actTitle')}
            stats={stats}
            points={points}
            valueLabel={t('actCallsUnit')}
            empty={!isAdmin ? t('actAdminOnly') : auditOff ? t('actAuditOff') : t('actNoCalls')}
          />
        </div>
      </section>
      <section aria-label={t('secRouting')}>
        <ProvidersCard />
      </section>
      <section aria-label={t('secEmbedding')}>
        <EmbeddingCard />
      </section>
    </div>
  )
}

function hourLabel(ts: string): string {
  const d = new Date(ts)
  return Number.isNaN(d.getTime()) ? ts : `${String(d.getHours()).padStart(2, '0')}:00`
}

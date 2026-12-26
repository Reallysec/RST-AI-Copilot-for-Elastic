// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { HugeiconsIcon } from '@hugeicons/react'
import {
  Activity02Icon,
  AlertCircleIcon,
  ClipboardCheckIcon,
  Loading03Icon,
  PauseIcon,
  PlayIcon,
  RefreshCwIcon,
  ShieldAlertIcon,
  TaskDone02Icon,
} from '@hugeicons/core-free-icons'

import {
  baselineState, loadState, urgentBadgeState, usePostureSummary,
} from '@/hooks/usePostureSummary'
import { useT, uiLocale } from '@/lib/i18n'
import { severitySlices } from '@/lib/severity'
import { cn } from '@/lib/utils'
import { Alert, AlertDescription } from '@/components/reui/alert'
import { MetricGrid, type MetricCardData } from '@/components/metric-grid'
import { RecentAlertsGrid } from '@/components/posture/RecentAlertsGrid'
import { TrendCard } from '@/components/charts/trend-card'
import { MixDonut } from '@/components/charts/mix-donut'
import { EntityList } from '@/components/shared/entity-list'
import { PageHeader } from '@/components/shell/page-header'
import { TimeRangePicker } from '@/components/shared/time-range-picker'
import { parseRange, serializeRange } from '@/lib/timeRangePicker'
import { Button } from '@/components/ui/button'
import { Toggle } from '@/components/ui/toggle'
import { commonCopy } from '@/locales/common'
import { postureCopy } from '@/locales/posture'

/*
 * 安全态势 —— 值班的第一屏：**此刻**在烧什么。
 *
 * 与运营报告的分界线是有意划的，否则这就是第四个显示同样四个数字的地方：
 *   运营报告  过去一段时间的**结论**。要生成、含 LLM 摘要和分诊、可投递可归档。
 *   这一页    此刻的**状态**。纯聚合、秒开、自动刷新、不调 LLM（不烧额度，
 *             所以挂在值班大屏上一天也没有代价）。
 *
 * 第二条规矩：**每个数字都要能点进去**。落到实时告警/基线/体检/分析记录的对应
 * 位置，否则它就只是一块好看的板子 —— 看到「6 条严重」之后没有下一步，等于没说。
 *
 * 从上到下：指标卡、时间线和严重度占比、最吵规则和最新告警。
 *
 * 取数不在这一页里：四个数的口径和首页那四格共用 `usePostureSummary`。
 */

const REFRESH_MS = 30_000
const DEFAULT_RANGE = '24h'

export function PosturePage() {
  const t = useT(postureCopy)
  const c = useT(commonCopy)
  const [rangeParam, setRangeParam] = useState(DEFAULT_RANGE)
  /* 自动刷新可暂停：正在看一张图的时候底下数字自己跳，比不刷新更烦人。 */
  const [live, setLive] = useState(true)
  const {
    stats, urgent, baselineFail, platformBad, analyses, recent,
    lastAt, refreshing, reload,
  } = usePostureSummary({
    range: rangeParam,
    refreshMs: live ? REFRESH_MS : undefined,
    recentLimit: 10,
  })
  const s = stats.data
  const urgentState = urgentBadgeState(stats)
  const blState = baselineState(baselineFail)
  const recentState = loadState(recent)
  // 时间线 / 饼 / 最吵规则读的是同一次统计：取不到时不能说「窗口内没有告警」。
  const statsEmpty = stats.error ? t('statsUnreadable') : !stats.loaded ? `${c('loading')}…` : t('noAlertsInWindow')

  return (
    <div className="@container flex w-full flex-col gap-5">
      <PageHeader
        title={t('title')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <TimeRangePicker
              value={parseRange(rangeParam)}
              onChange={(v) => setRangeParam(serializeRange(v))}
              presets={['1h', '6h', '24h', '7d', '30d']}
              allowAll={false}
              className="h-8"
            />
            {/* 自动刷新可暂停：正在看一张图的时候底下数字自己跳，比不刷新更烦人。
                开关：名字不变，开没开由 aria-pressed（Toggle 自带）和底色表达。 */}
            <Toggle
              variant="outline"
              size="sm"
              pressed={live}
              onPressedChange={setLive}
              data-testid="posture-auto-refresh"
            >
              <HugeiconsIcon icon={live ? PauseIcon : PlayIcon} strokeWidth={2} aria-hidden="true" />
              {t('autoRefresh')}
            </Toggle>
            <Button variant="outline" size="sm" onClick={() => void reload()} disabled={refreshing}>
              <HugeiconsIcon
                icon={refreshing ? Loading03Icon : RefreshCwIcon}
                strokeWidth={2}
                className={cn('size-3.5', refreshing && 'animate-spin')}
              />
              {c('refresh')}
            </Button>
          </div>
        }
      />

      {stats.error && (
        <Alert variant="destructive">
          <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} className="size-4" />
          <AlertDescription>{stats.error}</AlertDescription>
        </Alert>
      )}

      {/* 数据的更新时间跟着数据走 */}
      {lastAt && (
        <p className="-mb-2 text-xs text-muted-foreground">
          {t('updatedAt', { time: new Date(lastAt).toLocaleTimeString(uiLocale()) })}
        </p>
      )}

      <section aria-label={t('secKpi')}>
        <MetricGrid
          cards={[
            {
              id: 'total',
              title: t('kpiTotalTitle'),
              value: s ? s.total.toLocaleString(uiLocale()) : '—',
              icon: <HugeiconsIcon icon={ShieldAlertIcon} strokeWidth={2} aria-hidden="true" />,
              sparkline: (s?.over_time ?? []).map((pt) => pt.count),
              tone: 'info',
              href: '/alerts',
            },
            {
              id: 'urgent',
              title: t('kpiUrgentTitle'),
              value: s ? String(urgent) : '—',
              icon: <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} aria-hidden="true" />,
              // 数字本身就是状态，格子能点进去就是下一步 —— 不再挂「需先看/无高危」。
              // 只留「读不出来」：那时数字是「—」，不说明白会被当成没有。
              badge: urgentState === 'error' ? { label: t('kpiUnreadable'), tone: 'warning' } : undefined,
              tone: urgentState === 'urgent' ? 'destructive' : urgentState === 'clear' ? 'success' : 'info',
              href: '/alerts',
            },
            {
              id: 'baseline',
              title: t('kpiBaselineTitle'),
              // 加载中不是「从未巡检」，取不到也不是。
              detail: blState === 'never' ? t('kpiBaselineNever') : undefined,
              value: blState === 'value' ? String(baselineFail.data) : '—',
              icon: <HugeiconsIcon icon={ClipboardCheckIcon} strokeWidth={2} aria-hidden="true" />,
              badge: blState === 'error' ? { label: t('kpiUnreadable'), tone: 'warning' } : undefined,
              tone: blState === 'value'
                ? (baselineFail.data ?? 0) > 0 ? 'warning' : 'success'
                : 'info',
              href: '/baseline',
            },
            {
              id: 'platform',
              title: t('kpiPlatformTitle'),
              value: platformBad.data === null ? '—' : String(platformBad.data),
              icon: <HugeiconsIcon icon={Activity02Icon} strokeWidth={2} aria-hidden="true" />,
              tone: (platformBad.data ?? 0) > 0 ? 'warning' : 'success',
              href: '/platform',
            },
          ] satisfies MetricCardData[]}
        />
      </section>

      <section
        aria-label={t('secTimeline')}
        className="grid auto-rows-fr items-stretch gap-5 @4xl:grid-cols-3"
      >
        <div className="min-w-0 @4xl:col-span-2">
          <TrendCard
            className="h-full"
            title={t('timelineTitle')}
            points={(s?.over_time ?? []).map((p) => ({
              period: new Date(p.ts).toLocaleString(uiLocale(), {
                month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
              }),
              value: p.count,
            }))}
            valueLabel={t('unitAlerts')}
            empty={statsEmpty}
          />
        </div>
        <div className="min-w-0">
          <MixDonut
            className="h-full"
            title={t('severityMix')}
            centerLabel={t('unitAlerts')}
            // 严重度用全站那一张语义色，不落到图表调色板上（原来严重是蓝、低是粉）。
            slices={severitySlices(s?.by_severity ?? [])}
            emptyText={statsEmpty}
          />
        </div>
      </section>

      <section
        aria-label={t('secLists')}
        className="grid auto-rows-fr items-stretch gap-5 @4xl:grid-cols-2"
      >
        <div className="min-w-0">
          <EntityList
            className="h-full"
            title={t('noisyTitle')}
            rows={(s?.by_rule ?? []).map((b) => ({
              id: b.key,
              title: b.key,
              meta: t('noisyMeta', { n: b.count.toLocaleString(uiLocale()) }),
              /* 带上规则筛选跳过去 —— 这一格说的是「这条规则太吵」，点进去当然该
                 只看这条规则的告警，而不是从头翻整个列表。 */
              action: (
                <Button
                  variant="ghost"
                  size="sm"
                  // Button 渲染成 <a>：告诉 Base UI 这不是原生 button，否则每次进页面都报 nativeButton 错误。
                  nativeButton={false}
                  render={<Link to="/alerts" search={{ rule: b.key }} />}
                >
                  {c('view')}
                </Button>
              ),
            }))}
            footer={
              (s?.by_rule ?? []).length === 0 ? (
                <span className="text-13 text-muted-foreground">{statsEmpty}</span>
              ) : undefined
            }
          />
        </div>

        <div className="min-w-0">
          <RecentAlertsGrid
            title={t('recentTitle')}
            alerts={recent.data ?? []}
            // 最近告警接口出错时不能说「窗口内没有告警」。
            emptyText={
              recentState === 'error'
                ? t('recentUnreadable', { err: recent.error ?? '' })
                : recentState === 'loading' ? `${c('loading')}…` : t('noAlertsInWindow')
            }
          />
        </div>
      </section>

      <section
        aria-label={t('secArchive')}
        className="flex flex-wrap items-center gap-2 text-12 text-muted-foreground"
      >
        <HugeiconsIcon icon={TaskDone02Icon} strokeWidth={2} className="size-3.5" />
        {t('archivedCount', { n: analyses.data ?? '—' })}
        <Button variant="ghost" size="sm" nativeButton={false} render={<Link to="/analysis" />}>
          {t('goArchive')}
        </Button>
      </section>
    </div>
  )
}

export default PosturePage

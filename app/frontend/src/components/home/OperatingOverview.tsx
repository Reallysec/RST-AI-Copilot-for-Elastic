// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { Link } from '@tanstack/react-router'
import { useT, translate, uiLocale } from '@/lib/i18n'
import { componentsCopy } from '@/locales/components'
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react'
import {
  Activity02Icon, BellRingIcon, ClipboardCheckIcon, ScrollTextIcon,
} from '@hugeicons/core-free-icons'

import {
  baselineState, urgentBadgeState, usePostureSummary, type Loadable,
} from '@/hooks/usePostureSummary'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/reui/badge'
import {
  Frame, FrameFooter, FramePanel,
} from '@/components/reui/frame'

/*
 * 首页空态上的「今天要处理的」。
 *
 * 版式：一张 Frame 切四格，格与格之间是竖线，每格是
 * 图标+名字 / 大数 / 一个 Badge。
 *
 * 为什么放在这里而不是新开一页：`/` 是这个产品的对话面，是先前定下来的信息架构。
 * 但提问之前那一屏原来只有四条示例问题加一大片白 —— **打开产品的第一眼应该告诉你
 * 今天有什么要处理，而不是只问你想问什么。** 所以补在空态里：紧挨在输入框下面，
 * 问出第一个问题之后整块消失，不占对话的地方。
 *
 * 四个数**不在这里算**：口径（哪些算高危、哪些检查项算异常、取不到怎么写）和安全
 * 态势整页共用 `usePostureSummary`。这四格曾经自己取过一遍数，于是同一个数字在两
 * 个页面上有两套算法，对不上的时候没人说得清哪个对。
 */

type Cell = {
  id: string
  label: string
  icon: IconSvgElement
  href: string
  /** null = 还在取；'error' = 取不到；'none' = 取到了但没有数（一轮巡检都没跑过）。 */
  value: number | null | 'error' | 'none'
  badge?: { label: string; variant: 'secondary' | 'success-light' | 'warning-light' | 'destructive-light' }
}

const LOADING = '…'

/** Loadable → 这一格要显示的东西。取不到写 'error'，绝不写 0。 */
function cellValue<T extends number | null>(l: Loadable<T>): Cell['value'] {
  if (l.error !== null) return 'error'
  if (l.data === null) return null
  return l.data
}

export function OperatingOverview() {
  const t = useT(componentsCopy)
  const s = usePostureSummary({ range: '24h' })

  const alerts: Cell['value'] =
    s.stats.error !== null ? 'error' : s.stats.data ? s.stats.data.total : null
  // 只有真取到统计才能说「无高危」—— 加载中 urgent 是 0，原来照样亮绿色。
  const urgentState = urgentBadgeState(s.stats)
  // 一轮巡检都没跑过：不是「0 条不合规」，也不是「读不出来」—— 单独一档。
  // 原来「error 和 data 都是 null」就算没跑过，加载中也落进这一档，显示成「读不出来」。
  const bl = baselineState(s.baselineFail)
  const baselineScore = s.baselineScore

  const cells: Cell[] = [
    {
      id: 'alerts',
      label: t('ovAlerts'),
      icon: BellRingIcon,
      href: '/alerts',
      value: alerts,
      badge:
        urgentState === 'urgent'
          ? { label: t('ovUrgent', { n: s.urgent }), variant: 'destructive-light' }
          : urgentState === 'clear'
            ? { label: t('ovNoUrgent'), variant: 'success-light' }
            : undefined,
    },
    {
      id: 'baseline',
      label: t('ovBaseline'),
      icon: ClipboardCheckIcon,
      href: '/baseline',
      value: bl === 'loading' ? null : bl === 'error' ? 'error' : bl === 'never' ? 'none' : cellValue(s.baselineFail),
      badge: bl === 'loading'
        ? undefined
        : bl === 'never'
          ? { label: t('ovNeverRan'), variant: 'secondary' }
          : baselineScore == null
          ? { label: t('ovNotScored'), variant: 'secondary' }
          : baselineScore >= 80
            ? { label: t('ovScore', { score: baselineScore }), variant: 'success-light' }
            : { label: t('ovScore', { score: baselineScore }), variant: 'warning-light' },
    },
    {
      id: 'platform',
      label: t('ovPlatform'),
      icon: Activity02Icon,
      href: '/platform',
      value: cellValue(s.platformBad),
      badge: s.platformBad.data === 0
        ? { label: t('ovAllPass'), variant: 'success-light' }
        : (s.platformBad.data ?? 0) > 0
          ? { label: t('ovNeedsWork'), variant: 'warning-light' }
          : undefined,
    },
    {
      id: 'analysis',
      label: t('ovAnalysis'),
      icon: ScrollTextIcon,
      href: '/analysis',
      value: cellValue(s.analyses),
      badge: { label: t('ovReplayable'), variant: 'secondary' },
    },
  ]

  /* 这张卡挂在对话面的空态里，不一定有 @container 祖先 —— @ 变体没有祖先时永远
     不匹配，而且看起来跟写对了一模一样，所以容器开在卡自己身上。 */
  return (
    <Frame dense className="@container w-full">
      <FramePanel>
        {/* 输入框排到了它上面（2026-11-25），这里压成紧凑的一排：每格只剩名字、
            大数和一个 Badge（原来 Badge 后面那句说明删了，Badge 已经说清楚）。
            对话面那一列够宽（@xl）时一排四格；手机上 2×2，竖排四行太占地方。 */}
        <div className="grid grid-cols-2 items-stretch @xl:grid-cols-4">
          {cells.map((cell, i) => (
            <MetricCell key={cell.id} cell={cell} index={i} />
          ))}
        </div>
      </FramePanel>
      <FrameFooter>
        <Link
          to="/posture"
          className="text-xs text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:underline"
        >
          {t('ovSeeAll')}
        </Link>
      </FrameFooter>
    </Frame>
  )
}

/* 一格。2×2 时：每行第二格画左线、第二行画上线；一排四格时：除第一格外都画左线。 */
function MetricCell({ cell, index }: { cell: Cell; index: number }) {
  const unreadable = cell.value === 'error'

  return (
    <Link
      to={cell.href}
      data-testid={`overview-${cell.id}`}
      className={cn(
        'flex min-w-0 flex-col gap-1 border-border/70 px-2.5 py-2 outline-none transition-colors',
        'rounded-md hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring/50',
        index % 2 === 1 && 'border-s',
        index === 2 && '@xl:border-s',
        index >= 2 && 'border-t @xl:border-t-0',
      )}
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <HugeiconsIcon icon={cell.icon} strokeWidth={2} aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate text-xs font-medium">{cell.label}</span>
      </span>
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-lg font-semibold tabular-nums">
          {cell.value === null ? LOADING : typeof cell.value === 'number' ? cell.value.toLocaleString(uiLocale()) : '—'}
        </span>
        {unreadable ? (
          <Badge size="sm" variant="secondary">{translate(componentsCopy, 'ovUnreadable')}</Badge>
        ) : (
          cell.badge && (
            <Badge size="sm" variant={cell.badge.variant}>{cell.badge.label}</Badge>
          )
        )}
      </span>
    </Link>
  )
}

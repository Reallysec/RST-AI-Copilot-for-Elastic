// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'

import { HintTip } from '@/components/hint-tip'
import { Badge, type BadgeProps } from '@/components/reui/badge'
import { Frame, FramePanel } from '@/components/reui/frame'
import { cn } from '@/lib/utils'

/*
 * 全站的指标卡：一个数字一张卡，列数跟着卡数走。
 * 读的顺序是 名称 → 数字 → 说明；要处理的那一格只给图标和徽标上色。
 */

export type MetricTone = 'success' | 'info' | 'warning' | 'destructive'

export interface MetricCardData {
  /** 只有整格可点的卡要给，用来拼 data-testid。 */
  id?: string
  title: string
  value: string
  /** 跟在数字后面的次要部分，如「 / 291」「%」。 */
  valueSuffix?: string
  /** 只放数据或状态（「logs-*」「从未巡检」），不解释这一格数的是什么。 */
  detail?: string
  /** 第二行数据。 */
  hint?: string
  /** 口径说明：进标题旁的问号，不常驻。 */
  info?: string
  icon?: ReactNode
  badge?: { label: string; tone: MetricTone | 'neutral' }
  /** 按时间排列的计数，画成数字右边的小折线。 */
  sparkline?: number[]
  tone?: MetricTone
  /** 给了就整格可点。 */
  href?: string
}

/* 正常状态不上色，免得一排都是绿的，真正出事的那格反而不显眼。 */
const ALERT_TEXT: Partial<Record<MetricTone, string>> = {
  warning: 'text-warning',
  destructive: 'text-destructive',
}

const BADGE_VARIANT: Record<MetricTone | 'neutral', BadgeProps['variant']> = {
  success: 'success-light',
  info: 'info-light',
  warning: 'warning-light',
  destructive: 'destructive-light',
  neutral: 'secondary',
}

/* 三格不该排成 2 + 1，落单的那格像是少加载了一个。 */
const COLUMNS: Record<number, string> = {
  1: '',
  2: '@md:grid-cols-2',
  3: '@xl:grid-cols-3',
  4: '@md:grid-cols-2 @4xl:grid-cols-4',
}

export function MetricGrid({ cards }: { cards: MetricCardData[] }) {
  return (
    <div className="@container">
      <ul className={cn('grid auto-rows-fr gap-4', COLUMNS[cards.length] ?? COLUMNS[4])}>
        {cards.map((m) => (
          <li key={m.title} className="min-w-0">
            <Frame dense className="h-full">
              <Metric metric={m} />
            </Frame>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Metric({ metric: m }: { metric: MetricCardData }) {
  const accent = (m.tone && ALERT_TEXT[m.tone]) ?? 'text-muted-foreground'
  return (
    <FramePanel
      className={cn(
        'relative flex flex-1 flex-col gap-2',
        m.href && 'transition-colors hover:bg-accent/40 has-focus-visible:ring-2 has-focus-visible:ring-ring',
      )}
    >
      <div className="flex min-h-5 min-w-0 items-center gap-2 text-sm text-muted-foreground">
        {m.icon && <span className={cn('shrink-0 [&_svg]:size-4', accent)}>{m.icon}</span>}
        {m.href ? (
          // 链接伸满全格，名字就是标题；问号留在它上面，单独可点。
          <Link
            to={m.href}
            data-testid={`metric-link-${m.id}`}
            className="truncate outline-none after:absolute after:inset-0"
          >
            {m.title}
          </Link>
        ) : (
          <span className="truncate">{m.title}</span>
        )}
        {m.info && <span className="relative z-10 inline-flex"><HintTip text={m.info} /></span>}
        {m.badge && (
          <Badge variant={BADGE_VARIANT[m.badge.tone]} className="ml-auto">{m.badge.label}</Badge>
        )}
      </div>
      <div className="flex items-end justify-between gap-3">
        <p className="text-2xl font-medium tracking-tight tabular-nums">
          {m.value}
          {m.valueSuffix && <span className="text-base text-muted-foreground">{m.valueSuffix}</span>}
        </p>
        <Sparkline values={m.sparkline} className={accent} />
      </div>
      {(m.detail || m.hint) && (
        <div className="space-y-1 text-xs break-words text-muted-foreground">
          {m.detail && <p>{m.detail}</p>}
          {m.hint && <p>{m.hint}</p>}
        </div>
      )}
    </FramePanel>
  )
}

function Sparkline({ values = [], className }: { values?: number[]; className: string }) {
  const peak = Math.max(0, ...values)
  // 全是 0 时画出来是一条贴底的线，像有数据，所以不画。
  if (values.length < 2 || peak === 0) return null
  const line = values.map((v, i) => `${(i / (values.length - 1)) * 100},${31 - (v / peak) * 28}`).join(' ')
  return (
    <svg
      viewBox="0 0 100 32"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={cn('h-8 w-20 shrink-0', className)}
    >
      <polygon points={`0,32 ${line} 100,32`} className="fill-current opacity-10" />
      <polyline points={line} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

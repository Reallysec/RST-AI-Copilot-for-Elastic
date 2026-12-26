// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import type { ReactNode } from 'react'
import { Area, CartesianGrid, ComposedChart, XAxis, YAxis } from 'recharts'

import { Frame, FrameHeader, FramePanel, FrameTitle } from '@/components/reui/frame'
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { translate, uiLocale } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { componentsCopy } from '@/locales/components'

/* 一段时间的走势：可选的时间范围、几个摘要数，下面一张面积图。 */

export type TrendStat = {
  id: string
  label: string
  value: string
  note?: string
  tone?: 'default' | 'destructive'
  icon: ReactNode
}

export type TrendPoint = { period: string; value: number }

/** 纵轴宽度是固定的，大数写成 12K / 1.2万，否则首位会被裁掉。 */
const compact = (n: number) => new Intl.NumberFormat(uiLocale(), { notation: 'compact' }).format(n)

export function TrendCard({
  title, tabs = [], activeTab, onTabChange, stats = [], points, valueLabel, empty, className,
}: {
  title: string
  /** 时间范围。选的就是下面这张图的范围，所以放在卡头。 */
  tabs?: { value: string; label: string }[]
  activeTab?: string
  onTabChange?: (value: string) => void
  stats?: TrendStat[]
  points: TrendPoint[]
  /** 数值的单位，显示在浮层里。 */
  valueLabel: string
  empty?: ReactNode
  className?: string
}) {
  return (
    // min-w-0：否则手机上卡片会被时间范围标签撑宽，超出部分被裁掉。
    <Frame dense className={cn('min-w-0', className)}>
      <FrameHeader className="flex-row flex-wrap items-center justify-between gap-2">
        <FrameTitle>{title}</FrameTitle>
        {tabs.length > 0 && (
          <Tabs value={activeTab} onValueChange={(v) => onTabChange?.(String(v))}>
            <TabsList>
              {tabs.map((o) => <TabsTrigger key={o.value} value={o.value}>{o.label}</TabsTrigger>)}
            </TabsList>
          </Tabs>
        )}
      </FrameHeader>

      <FramePanel className="flex flex-1 flex-col gap-4">
        {stats.length > 0 && (
          <dl className="flex flex-wrap gap-x-8 gap-y-3">
            {stats.map((s) => (
              <div key={s.id}>
                <dt className="flex items-center gap-1.5 text-xs text-muted-foreground [&_svg]:size-3.5">
                  {s.icon}
                  {s.label}
                </dt>
                <dd className="mt-0.5 flex items-baseline gap-1.5">
                  <span className={cn('text-lg font-semibold tabular-nums', s.tone === 'destructive' && 'text-destructive')}>
                    {s.value}
                  </span>
                  {s.note && <span className="text-xs text-muted-foreground">{s.note}</span>}
                </dd>
              </div>
            ))}
          </dl>
        )}

        {points.length > 0 ? (
          <ChartContainer
            role="img"
            aria-label={title}
            config={{ value: { label: valueLabel, color: 'var(--color-primary)' } }}
            // 要有明确高度：只给 min-h 时，外层高度不固定，recharts 量到的是 0，图是空的。
            className="aspect-auto h-52 w-full grow"
          >
            <ComposedChart data={points} margin={{ top: 4, right: 24, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="period" axisLine={false} tickLine={false} tickMargin={8} minTickGap={32} />
              <YAxis width={48} tickFormatter={compact} axisLine={false} tickLine={false} allowDecimals={false} tickCount={4} />
              <ChartTooltip content={<ChartTooltipContent />} />
              {/* 只有一个点时面积图是空的，把点画出来。 */}
              <Area
                dataKey="value"
                type="monotone"
                stroke="var(--color-value)"
                strokeWidth={2}
                fill="var(--color-value)"
                fillOpacity={0.12}
                dot={points.length === 1}
                // 页面每次重渲染都会给新数组，动画会一遍遍从头播，图看着像空的。
                isAnimationActive={false}
              />
            </ComposedChart>
          </ChartContainer>
        ) : (
          <p className="flex min-h-52 flex-1 items-center justify-center text-sm text-muted-foreground">
            {empty ?? translate(componentsCopy, 'chartEmpty')}
          </p>
        )}
      </FramePanel>
    </Frame>
  )
}

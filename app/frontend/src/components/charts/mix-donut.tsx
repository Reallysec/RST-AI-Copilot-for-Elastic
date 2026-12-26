// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { Frame, FrameHeader, FramePanel, FrameTitle } from '@/components/reui/frame'
import { translate, uiLocale } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { componentsCopy } from '@/locales/components'

/*
 * 占比环 + 明细表。环只负责「哪种最多」，准确数字看旁边的表。
 * 时间范围由所在页面统一选，这张卡自己不带筛选。
 */

export type DonutSlice = {
  key: string
  name: string
  count: number
  /** 自带语义色的类别（如严重度）在这里指定；不给就按顺序取图表色。 */
  color?: string
}

/* 变量名要写全：Tailwind 只输出源码里能找到全名的主题变量，拼出来的名字不会有定义。 */
const SERIES_COLORS = [
  'var(--color-chart-1)',
  'var(--color-chart-2)',
  'var(--color-chart-3)',
  'var(--color-chart-4)',
  'var(--color-chart-5)',
]
const RADIUS = 42
/* 段与段之间留的空隙，单位是圆周的百分比。 */
const GAP = 1.2

export function MixDonut({
  title, centerLabel, slices, emptyText = translate(componentsCopy, 'chartEmpty'), className,
}: {
  title: string
  centerLabel: string
  slices: DonutSlice[]
  emptyText?: string
  className?: string
}) {
  const total = slices.reduce((n, s) => n + s.count, 0)
  const fmt = (n: number) => n.toLocaleString(uiLocale())

  const shares = slices.map((s, i) => ({
    ...s,
    color: s.color ?? SERIES_COLORS[i % SERIES_COLORS.length],
    pct: total ? (s.count / total) * 100 : 0,
    start: total ? (slices.slice(0, i).reduce((n, p) => n + p.count, 0) / total) * 100 : 0,
  }))
  const gap = shares.filter((s) => s.count > 0).length > 1 ? GAP : 0

  return (
    <Frame dense className={cn('min-w-0', className)}>
      <FrameHeader>
        <FrameTitle>{title}</FrameTitle>
      </FrameHeader>
      <FramePanel className="@container flex flex-col justify-center">
        {total === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">{emptyText}</p>
        ) : (
          <div className="flex flex-col items-center gap-x-6 gap-y-4 @2xs:flex-row">
            <div className="relative size-32 shrink-0">
              <svg
                viewBox="0 0 100 100"
                role="img"
                aria-label={translate(componentsCopy, 'donutTotalAria', { title, total })}
                className="size-full -rotate-90"
              >
                {shares.filter((s) => s.count > 0).map((s) => (
                  <circle
                    key={s.key}
                    cx={50}
                    cy={50}
                    r={RADIUS}
                    pathLength={100}
                    fill="none"
                    stroke={s.color}
                    strokeWidth={11}
                    strokeDasharray={`${Math.max(s.pct - gap, 0.6)} 100`}
                    strokeDashoffset={-s.start}
                  >
                    <title>{`${s.name} ${fmt(s.count)}`}</title>
                  </circle>
                ))}
              </svg>
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xl font-semibold tabular-nums">{fmt(total)}</span>
                <span className="text-xs text-muted-foreground">{centerLabel}</span>
              </div>
            </div>

            <ul className="w-full min-w-0 space-y-2.5 text-sm">
              {shares.map((s) => (
                <li key={s.key} className="flex items-center gap-2 tabular-nums">
                  <span aria-hidden="true" className="size-2 shrink-0 rounded-xs" style={{ background: s.color }} />
                  <span className="min-w-0 flex-1 truncate" title={s.name}>{s.name}</span>
                  <span className="font-medium">{fmt(s.count)}</span>
                  <span className="w-9 text-right text-xs text-muted-foreground">{Math.round(s.pct)}%</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </FramePanel>
    </Frame>
  )
}

// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { useId, useState } from 'react'
import { format, subMonths } from 'date-fns'
import type { DateRange } from 'react-day-picker'
import { HugeiconsIcon } from '@hugeicons/react'
import { Calendar03Icon } from '@hugeicons/core-free-icons'

import { cn } from '@/lib/utils'
import { Calendar } from '@/components/ui/calendar'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Separator } from '@/components/ui/separator'
import { useGate, type GateLevel } from '@/hooks/useGate'
import { useLang, useT } from '@/lib/i18n'
import { commonCopy } from '@/locales/common'
import { componentsCopy } from '@/locales/components'
import {
  calendarLocale, DEFAULT_PRESETS, draftFromValue, normalizeHHmm, presetLabel, rangeLabel,
  type PresetKey, type TimeRange,
} from '@/lib/timeRangePicker'

/*
 * 时间范围选择器 —— 预设 + 精确到分钟的自定义区间。
 *
 * 日历 + 起止两个时间输入放在一个 Popover 里，
 * 左边加一列预设：安全排查九成时间用的是「近 1 小时」这种，剩下一成是「昨晚
 * 21:47 到 22:15」那种精确窗口，两种都得快。
 *
 * 预设存的是 key 不是算好的时间戳：`近 24 小时` 必须跟着当前时间滑动，存成一对
 * 固定的 ISO，页面开着不动半小时后看到的就是半小时前的「近 24 小时」。自定义
 * 区间反过来存绝对值 —— 那正是它的意义。
 */

function withTime(day: Date, hhmm: string): Date {
  const [h, m] = hhmm.split(':').map((x) => Number(x) || 0)
  const out = new Date(day)
  out.setHours(h, m, 0, 0)
  return out
}

export function TimeRangePicker({
  value,
  onChange,
  presets = DEFAULT_PRESETS,
  allowAll = true,
  gate,
  label,
  pressed,
  className,
}: {
  value: TimeRange
  onChange: (v: TimeRange) => void
  /** 触发按钮上的文字，不传就显示当前区间。作为分段控件里的「自定义」一段时用。 */
  label?: string
  /** 作为分段控件的一段时，这一段是否选中（写进 aria-pressed）。 */
  pressed?: boolean
  /** 这一页要给的快捷档。告警要 5 分钟，审计不需要。 */
  presets?: PresetKey[]
  /** 关掉「全部时间」—— 报告这类场景没有「不限时间」这个选项。 */
  allowAll?: boolean
  /** 改范围本身就会触发一个要权限的动作时（运营报告：选了就生成），按这一档闸住。 */
  gate?: GateLevel
  className?: string
}) {
  const t = useT(componentsCopy)
  const c = useT(commonCopy)
  const lang = useLang()
  const { allowed, reason } = useGate(gate ?? 'write')
  const blocked = gate !== undefined && !allowed
  const hintId = useId()
  const [open, setOpen] = useState(false)

  // 草稿：每次打开时按当前值重算（见 draftFromValue）。自定义区间接着改，预设
  // 则以它换算出的窗口为起点 —— 从「近 24 小时」微调到「近 24 小时里的某两小时」
  // 是最常见的下一步。
  const [initial] = useState(() => draftFromValue(value))
  const [range, setRange] = useState<DateRange | undefined>({ from: initial.from, to: initial.to })
  const [fromTime, setFromTime] = useState(initial.fromTime)
  const [toTime, setToTime] = useState(initial.toTime)
  const [err, setErr] = useState<string | null>(null)
  /* 两个时间框是文本框、不是 `type="time"`：后者的显示格式跟浏览器语言走，
     中文界面在英文浏览器里会显示成 "01:57 am"，和预览行的 24 小时制对不上。
     格式由 normalizeHHmm 兜住。 */

  function onOpenChange(next: boolean) {
    if (next && blocked) return
    if (next) {
      const d = draftFromValue(value)
      setRange({ from: d.from, to: d.to })
      setFromTime(d.fromTime)
      setToTime(d.toTime)
      setErr(null)
    }
    setOpen(next)
  }

  function pickPreset(key: PresetKey | 'all') {
    onChange(key === 'all' ? { kind: 'all' } : { kind: 'preset', preset: key })
    setOpen(false)
  }

  // 改了任何一处，上一次「应用」的报错就不再成立 —— 原来它会一直挂着。
  function edit<T>(set: (v: T) => void) {
    return (v: T) => {
      set(v)
      setErr(null)
    }
  }

  const draftLabel = (() => {
    if (!range?.from) return t('pickOnCalendar')
    const ft = normalizeHHmm(fromTime)
    const tt = normalizeHHmm(toTime)
    if (!ft || !tt) return t('errBadTime')
    const a = withTime(range.from, ft)
    const b = withTime(range.to ?? range.from, tt)
    return `${format(a, 'yyyy-MM-dd HH:mm')} → ${format(b, 'yyyy-MM-dd HH:mm')}`
  })()

  function apply() {
    if (!range?.from) return setErr(t('errPickDay'))
    const ft = normalizeHHmm(fromTime)
    const tt = normalizeHHmm(toTime)
    if (!ft || !tt) return setErr(t('errBadTime'))
    const since = withTime(range.from, ft)
    // 只点了一天 = 那一天之内的一段（起止同日），这是按分钟排查时最常见的情形。
    const until = withTime(range.to ?? range.from, tt)
    if (until <= since) return setErr(t('errEndBeforeStart'))
    setErr(null)
    onChange({ kind: 'custom', since: since.toISOString(), until: until.toISOString() })
    setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            className={cn(
              'justify-between gap-2',
              blocked && 'aria-disabled:cursor-not-allowed aria-disabled:opacity-50',
              className,
            )}
            aria-disabled={blocked || undefined}
            aria-describedby={blocked ? hintId : undefined}
            aria-pressed={pressed}
            title={blocked ? reason : undefined}
          >
            <HugeiconsIcon icon={Calendar03Icon} strokeWidth={2} className="size-3.5 shrink-0" />
            <span className="truncate">{label ?? rangeLabel(value)}</span>
          </Button>
        }
      />
      {blocked && (
        <span id={hintId} className="sr-only">
          {reason}
        </span>
      )}
      {/* `PopoverContent` 自带 `w-72 flex-col p-2.5` —— 不覆盖方向的话预设列和日历
          会上下叠成一条窄柱，日历被压到只剩半个月宽。 */}
      <PopoverContent align="start" className="w-auto max-w-[calc(100vw-2rem)] flex-row gap-0 p-0">
        {/* 没有任何快捷档时（运营报告：快捷档已经是页面上的分段控件）整列不渲染。 */}
        {(allowAll || presets.length > 0) && (
        <div className="flex w-36 shrink-0 flex-col gap-0.5 border-r border-border p-2">
          <span className="px-2 pt-1 pb-1.5 text-11 font-medium tracking-wide text-muted-foreground">
            {t('presets')}
          </span>
          {allowAll && (
            <PresetButton
              active={value.kind === 'all'}
              onClick={() => pickPreset('all')}
              label={t('allTime')}
            />
          )}
          {presets.map((key) => (
            <PresetButton
              key={key}
              active={value.kind === 'preset' && value.preset === key}
              onClick={() => pickPreset(key)}
              label={presetLabel(key)}
            />
          ))}
        </div>
        )}

        <div className="flex flex-col">
          {/* 两个月并排：跨天的区间（「上周五晚上到周六早上」）在单月视图里要翻页，
              翻页就看不见已经选中的那一端了。窄屏退回单月。 */}
          <Calendar
            mode="range"
            selected={range}
            onSelect={edit(setRange)}
            numberOfMonths={2}
            // 月份、星期名跟界面语言走；不传就一律是英文。
            locale={calendarLocale(lang)}
            // 默认停在「上个月 + 本月」而不是「本月 + 下个月」：日志在过去，
            // 右边那一整列未来日期是全灰的，白占半个面板。
            defaultMonth={subMonths(new Date(), 1)}
            showOutsideDays={false}
            // 未来没有日志。放开只会让人选出一个必然空的窗口，再去排查「为什么没数据」。
            disabled={{ after: new Date() }}
            className="p-3 max-sm:[&_.rdp-months]:flex-col"
          />

          <Separator />

          <div className="flex flex-wrap items-end justify-between gap-3 p-3">
            <TimeFields
              fromTime={fromTime}
              toTime={toTime}
              onFromTime={edit(setFromTime)}
              onToTime={edit(setToTime)}
              startLabel={t('startTime')}
              endLabel={t('endTime')}
            />

            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
                {c('cancel')}
              </Button>
              <Button size="sm" onClick={apply}>
                {t('apply')}
              </Button>
            </div>
          </div>

          {/* 应用之前先把结果写出来 —— 日历上两个高亮的格子加两个时间框，脑子里
              拼出「9月5日 21:47 到 9月6日 02:15」是要费一秒的。 */}
          <div className="border-t border-border px-3 py-2 text-12 text-muted-foreground">
            {err ? (
              <span className="text-destructive">{err}</span>
            ) : (
              <span className="font-mono">{draftLabel}</span>
            )}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}

/*
 * 起止两个时间框（复测 N-1）。以前外层是 `FieldGroup`：它带
 * `@container/field-group`（container-type: inline-size），自身没有固有宽度，
 * 放进 `flex-wrap` 那一行又是 `w-auto`，于是被压到约 22px —— 框里的时间看不见，
 * 中文标签被挤成竖排。`type="time"` 时浏览器给了最小宽度遮住了这个问题，
 * 换成文本框后才露出来。这里用普通 flex 容器，每个框给定宽且不收缩；可换行，
 * 390px 窄屏上弹层放不下两个并排的框时第二个落到下一行，不把弹层撑出屏幕。
 */
export function TimeFields({
  fromTime,
  toTime,
  onFromTime,
  onToTime,
  startLabel,
  endLabel,
}: {
  fromTime: string
  toTime: string
  onFromTime: (v: string) => void
  onToTime: (v: string) => void
  startLabel: string
  endLabel: string
}) {
  const fields = [
    { id: 'range-from-time', label: startLabel, value: fromTime, onChange: onFromTime },
    { id: 'range-to-time', label: endLabel, value: toTime, onChange: onToTime },
  ]
  return (
    <div data-slot="time-fields" className="flex flex-row flex-wrap gap-3">
      {fields.map((f) => (
        <Field key={f.id} className="w-24 shrink-0 gap-1.5">
          <FieldLabel htmlFor={f.id} className="whitespace-nowrap">
            {f.label}
          </FieldLabel>
          <Input
            id={f.id}
            type="text"
            inputMode="numeric"
            placeholder="HH:mm"
            maxLength={5}
            value={f.value}
            onChange={(e) => f.onChange(e.target.value)}
            aria-invalid={normalizeHHmm(f.value) ? undefined : true}
            className="h-9 w-full font-mono tabular-nums"
          />
        </Field>
      ))}
    </div>
  )
}

function PresetButton({
  active,
  onClick,
  label,
}: {
  active: boolean
  onClick: () => void
  label: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'rounded-md px-2 py-1.5 text-left text-13 transition-colors',
        active ? 'bg-accent font-medium text-accent-foreground' : 'hover:bg-accent/60',
      )}
    >
      {label}
    </button>
  )
}

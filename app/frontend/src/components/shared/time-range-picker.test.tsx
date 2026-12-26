// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { TimeFields } from '@/components/shared/time-range-picker'

/*
 * 2026-11-22 复测 N-1：起止时间框被压到约 22px。根因是外层 FieldGroup 的
 * `@container`（container-type: inline-size 没有固有宽度）放在 flex-wrap 行里。
 */
describe('TimeFields', () => {
  const html = renderToStaticMarkup(
    <TimeFields
      fromTime="09:05"
      toTime="21:47"
      onFromTime={() => {}}
      onToTime={() => {}}
      startLabel="开始时间"
      endLabel="结束时间"
    />,
  )

  it('外层不是 container-query 容器，不会被压成零宽', () => {
    expect(html).not.toContain('@container')
    expect(html).toContain('data-slot="time-fields"')
    // 窄屏可以换行：并排放不下时不把弹层撑出屏幕。
    expect(html).toMatch(/data-slot="time-fields" class="[^"]*flex-wrap/)
  })

  it('两个框都有固定宽度且不收缩，标签不换行', () => {
    const fields = html.match(/data-slot="field"[^>]*class="[^"]*"/g) ?? []
    expect(fields).toHaveLength(2)
    for (const f of fields) {
      expect(f).toContain('w-24')
      expect(f).toContain('shrink-0')
    }
    expect(html.match(/whitespace-nowrap/g)).toHaveLength(2)
  })

  it('仍是 24 小时制文本框，值照常显示', () => {
    expect(html).not.toContain('type="time"')
    expect(html.match(/type="text"/g)).toHaveLength(2)
    expect(html).toContain('value="09:05"')
    expect(html).toContain('value="21:47"')
    expect(html).toContain('开始时间')
  })
})

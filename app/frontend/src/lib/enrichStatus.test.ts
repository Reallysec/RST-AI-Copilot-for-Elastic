// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { describe, expect, it, vi } from 'vitest'

import { afterCsvImport } from '@/lib/enrichStatus'

/* L-25：CSV 导入成功后重读数据源状态，再通知页面。 */
describe('afterCsvImport', () => {
  it('reloads the source status and then tells the page', () => {
    const calls: string[] = []
    const reload = vi.fn(() => calls.push('reload'))
    const onImported = vi.fn(() => calls.push('page'))
    afterCsvImport(reload, onImported)()
    expect(calls).toEqual(['reload', 'page'])
  })

  it('reloads even when the page passes no callback', () => {
    const reload = vi.fn()
    afterCsvImport(reload)()
    expect(reload).toHaveBeenCalledOnce()
  })
})

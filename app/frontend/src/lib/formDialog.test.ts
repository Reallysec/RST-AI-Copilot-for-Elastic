// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { describe, expect, it, vi } from 'vitest'

import { formDialogOpenChange } from '@/lib/formDialog'

/* M-16：处置手册上传框、基线规则编辑框，点遮罩不该把填好的内容扔掉。 */
describe('formDialogOpenChange', () => {
  it('ignores an outside press', () => {
    const setOpen = vi.fn()
    formDialogOpenChange(setOpen)(false, { reason: 'outside-press' })
    expect(setOpen).not.toHaveBeenCalled()
  })

  it.each(['escape-key', 'close-press', undefined])('still closes on %s', (reason) => {
    const setOpen = vi.fn()
    formDialogOpenChange(setOpen)(false, { reason })
    expect(setOpen).toHaveBeenCalledWith(false)
  })

  it('opens normally', () => {
    const setOpen = vi.fn()
    formDialogOpenChange(setOpen)(true, { reason: 'trigger-press' })
    expect(setOpen).toHaveBeenCalledWith(true)
  })
})

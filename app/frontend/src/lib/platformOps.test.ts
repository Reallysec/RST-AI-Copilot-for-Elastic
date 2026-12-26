// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { describe, expect, it } from 'vitest'

import { platformErrorText } from '@/lib/platformOps'

describe('platformErrorText', () => {
  it('falls back when the message is empty', () => {
    expect(platformErrorText(new Error(''), '体检失败')).toBe('体检失败')
  })

  it('keeps a real message and survives non-errors', () => {
    expect(platformErrorText(new Error('ES 不可达'), '体检失败')).toBe('ES 不可达')
    expect(platformErrorText(null, '体检失败')).toBe('体检失败')
  })
})

// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { describe, expect, it } from 'vitest'

import { insertTargetIndex } from '@/lib/fieldDict'

/* L-24：插入到查询用扫描过的索引，不是输入框里后来改成的值。 */
describe('insertTargetIndex', () => {
  it('prefers the scanned index over a later edit in the box', () => {
    expect(insertTargetIndex('logs-auth-*', 'metrics-*')).toBe('logs-auth-*')
  })

  it('falls back to the box when nothing was scanned', () => {
    expect(insertTargetIndex(undefined, '  logs-* ')).toBe('logs-*')
    expect(insertTargetIndex(null, '   ')).toBeUndefined()
  })
})

// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { describe, expect, it } from 'vitest'

import { draftFor, isSelfReset, roleEditable, type KeyedDraft } from './users-state'

describe('draftFor（H-10 重置密码弹窗沿用上一个人的输入 / M-21 新建弹窗取消后不清空）', () => {
  const blank = { password: '' }

  it('换了一个人打开，草稿是空的', () => {
    let d: KeyedDraft<typeof blank> = { key: null, value: blank }
    d = draftFor(d, 'analyst1', blank)
    d = { ...d, value: { password: 'SecretForA123' } }
    d = draftFor(d, null, blank)          // Esc 关掉
    d = draftFor(d, 'viewer1', blank)     // 对另一个人打开
    expect(d.value.password).toBe('')
  })

  it('关掉再对同一个人（或同一个新建弹窗）打开，也是空的', () => {
    let d: KeyedDraft<typeof blank> = { key: 'open', value: { password: 'pw' } }
    d = draftFor(d, null, blank)
    expect(d.value.password).toBe('pw')   // 关的时候不清，退场动画里不闪
    d = draftFor(d, 'open', blank)
    expect(d.value.password).toBe('')
  })

  it('同一次打开期间不动草稿（返回同一个对象，不触发重渲染）', () => {
    const d: KeyedDraft<typeof blank> = { key: 'a', value: { password: 'x' } }
    expect(draftFor(d, 'a', blank)).toBe(d)
  })
})

describe('roleEditable（M-22 管理员可以把自己降级）', () => {
  it('自己那一行不能改', () => {
    expect(roleEditable('boss', 'boss')).toBe(false)
    expect(roleEditable('ana', 'boss')).toBe(true)
  })
  it('me 还没回来时不抢先禁用', () => {
    expect(roleEditable('boss', '')).toBe(true)
  })
})

describe('isSelfReset（L-35 在自己那一行重置密码会把自己踢下线）', () => {
  it('只有目标是自己时为真', () => {
    expect(isSelfReset('boss', 'boss')).toBe(true)
    expect(isSelfReset('ana', 'boss')).toBe(false)
    expect(isSelfReset(null, 'boss')).toBe(false)
    expect(isSelfReset('boss', '')).toBe(false)
  })
})

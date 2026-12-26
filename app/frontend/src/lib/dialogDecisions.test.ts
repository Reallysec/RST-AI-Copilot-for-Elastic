// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { afterEach, describe, expect, it } from 'vitest'

import { confidenceLabel, feishuAction, shouldOfferEscalatePush } from '@/lib/dialogDecisions'
import { setLang } from '@/lib/i18n'

afterEach(() => setLang('zh'))

const writer = { allowed: true, reason: '' }
const viewer = { allowed: false, reason: '只读账号不能做这个操作' }

describe('shouldOfferEscalatePush (H-5 分诊页打开调查弹窗点「升级」)', () => {
  it('处置交给调用方时弹窗不再问 —— 分诊页自己会问、会推', () => {
    expect(
      shouldOfferEscalatePush({ delegated: true, prev: 'open', next: 'escalated', notifyState: 'idle' }),
    ).toBe(false)
  })

  it('弹窗自己管处置时（查询页）照旧问一次', () => {
    expect(
      shouldOfferEscalatePush({ delegated: false, prev: null, next: 'escalated', notifyState: 'idle' }),
    ).toBe(true)
    expect(
      shouldOfferEscalatePush({ delegated: false, prev: 'escalated', next: 'escalated', notifyState: 'idle' }),
    ).toBe(false)
    expect(
      shouldOfferEscalatePush({ delegated: false, prev: null, next: 'escalated', notifyState: 'sent' }),
    ).toBe(false)
  })
})

describe('feishuAction', () => {
  it('H-6 发送失败后不锁死，标签是「发送失败，重试」', () => {
    const a = feishuAction('error', writer)
    expect(a.disabled).toBe(false)
    expect(a.labelKey).toBe('sendFailedRetry')
  })

  it('只有真的发成功才锁住并写「已发送」', () => {
    expect(feishuAction('done', writer)).toMatchObject({ disabled: true, labelKey: 'sentToFeishu' })
    expect(feishuAction('sending', writer).disabled).toBe(true)
    expect(feishuAction('idle', writer)).toMatchObject({ disabled: false, labelKey: 'sendToFeishu' })
  })

  it('M-4 只读账号禁用，提示里说原因', () => {
    const a = feishuAction('idle', viewer)
    expect(a.disabled).toBe(true)
    expect(a.hint).toBe(viewer.reason)
  })

  it('还没有结果时不能发', () => {
    expect(feishuAction('idle', writer, false).disabled).toBe(true)
  })
})

describe('confidenceLabel (M-3 置信度显示原始值)', () => {
  it('按界面语言翻译', () => {
    setLang('zh')
    expect(confidenceLabel('high')).toBe('高')
    expect(confidenceLabel('medium')).toBe('中')
    setLang('en')
    expect(confidenceLabel('low')).toBe('Low')
  })

  it('认不出的值原样显示', () => {
    expect(confidenceLabel('weird')).toBe('weird')
  })
})

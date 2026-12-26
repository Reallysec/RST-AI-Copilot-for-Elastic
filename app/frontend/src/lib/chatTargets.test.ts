// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { describe, expect, it } from 'vitest'

import {
  docTargetIndex,
  parseSuggestedDsl,
  planHydrate,
  replayTurnIndex,
  triageEnvelope,
} from '@/lib/chatTargets'

/*
 * 智能查询把索引交给下游的几处（审计 H-1 ~ H-4、L-3）。首页默认自动路由，页面级的
 * index 在自动模式下是空串，直接读它的下游会把 "" 发给后端。
 */

describe('docTargetIndex (H-1 结果行「调查 / 解释」的索引)', () => {
  it('自动路由：用这一轮实际查的索引，而不是页面上的空串', () => {
    expect(docTargetIndex('logs-auth', undefined)).toBe('logs-auth')
  })

  it('多索引 / 空的一轮退到文档自带的 _index', () => {
    expect(docTargetIndex('a,b,c', 'b')).toBe('b')
    expect(docTargetIndex('', '.ds-logs-000001')).toBe('.ds-logs-000001')
  })

  it('两者都没有才是空串', () => {
    expect(docTargetIndex('', undefined)).toBe('')
  })
})

describe('replayTurnIndex (H-2 打开历史会话后「运行」)', () => {
  it('用服务端存的这一轮的索引', () => {
    expect(replayTurnIndex('logs-nginx', '')).toBe('logs-nginx')
  })

  it('老记录没存索引时退回页面当前值', () => {
    expect(replayTurnIndex(undefined, 'pinned')).toBe('pinned')
    expect(replayTurnIndex(null, '')).toBe('')
  })
})

describe('planHydrate (H-3 「查这个主体」跳过来)', () => {
  it('只带问题、没有索引也要发（自动路由），不能悄悄丢掉', () => {
    expect(planHydrate({ question: '查一下 host web-01' }, '')).toEqual({
      kind: 'send',
      question: '查一下 host web-01',
      index: '',
    })
  })

  it('带缓存 DSL 又有索引 → 直接回放', () => {
    const dsl = { query: { match_all: {} } }
    expect(planHydrate({ question: 'q', index: 'logs', dsl }, '')).toEqual({
      kind: 'replay',
      question: 'q',
      index: 'logs',
      dsl,
    })
  })

  it('带 DSL 却没有索引 → 退成重新生成，而不是丢掉', () => {
    expect(planHydrate({ question: 'q', dsl: { size: 1 } }, '')?.kind).toBe('send')
  })

  it('没有问题才什么都不做', () => {
    expect(planHydrate(null, 'x')).toBeNull()
    expect(planHydrate({ question: '  ' }, 'x')).toBeNull()
  })
})

describe('triageEnvelope (H-4 送去分诊)', () => {
  it('保留 _index，分诊页的深入调查靠它找回原始日志索引', () => {
    const out = triageEnvelope([{ _id: '1', _index: 'logs-auth', _source: { a: 1 } }, { _id: '2' }])
    expect(out[0]).toEqual({ _id: '1', _index: 'logs-auth', _source: { a: 1 } })
    expect(out[1]).toEqual({ _id: '2', _source: {} })
  })
})

describe('parseSuggestedDsl (L-3 负反馈里的建议 DSL)', () => {
  it('只收 JSON 对象：数组 / 数字能解析但后端 dict 会 422', () => {
    expect(parseSuggestedDsl('[1,2]').ok).toBe(false)
    expect(parseSuggestedDsl('42').ok).toBe(false)
    expect(parseSuggestedDsl('null').ok).toBe(false)
    expect(parseSuggestedDsl('{bad').ok).toBe(false)
  })

  it('对象照收，空串等于不填', () => {
    expect(parseSuggestedDsl('{"size":1}')).toEqual({ ok: true, value: { size: 1 } })
    expect(parseSuggestedDsl('  ')).toEqual({ ok: true, value: undefined })
  })
})

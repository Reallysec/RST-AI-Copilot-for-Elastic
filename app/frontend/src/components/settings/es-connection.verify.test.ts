// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { afterEach, describe, expect, it } from 'vitest'

import { setLang } from '@/lib/i18n'
import {
  createProbeSequencer, EMPTY_ES, esConfigKey, esTestFailureMessage, esVerifiedFor, verifyCertsOn,
} from './es-connection-state'

/*
 * verify_certs 的默认值必须和后端 `_verify_certs()` 一致：未设置时校验证书（true）。
 * 这条闸挡的是那个真 bug —— 空开关按 false 解释会让「测试连接」用不校验、实际查询
 * 用校验，自签名 https 集群测通却处处连不上。
 */
describe('verifyCertsOn', () => {
  it('未设置（空串）按后端默认：校验', () => {
    expect(verifyCertsOn('')).toBe(true)
    expect(verifyCertsOn('   ')).toBe(true)
  })

  it('显式 false 才不校验', () => {
    expect(verifyCertsOn('false')).toBe(false)
    expect(verifyCertsOn('False')).toBe(false)
  })

  it('显式 true 校验', () => {
    expect(verifyCertsOn('true')).toBe(true)
    expect(verifyCertsOn('TRUE')).toBe(true)
  })
})

/*
 * 2026-11-22 UI 审计 H-11：点了「测试连接」、结果回来前改了地址，旧请求回来的 ok
 * 曾经放行了没测过的新地址。现在：结果只记到它测的那套参数上，过期的回包丢掉。
 */
describe('ES 测试结果只对它测过的那套参数有效', () => {
  const base = { ...EMPTY_ES, 'es.url': 'http://es-a:9200', 'es.user': 'elastic', 'es.password': 'pw' }

  it('测通 A 不能证明改过地址的 B', () => {
    const keyA = esConfigKey(base, 'basic')
    const keyB = esConfigKey({ ...base, 'es.url': 'http://es-b:9200' }, 'basic')
    const test = { phase: 'ok' as const, key: keyA }
    expect(esVerifiedFor(test, keyA)).toBe(true)
    expect(esVerifiedFor(test, keyB)).toBe(false)
  })

  it('认证方式、凭据、TLS 任何一项变了都是另一套', () => {
    const k = esConfigKey(base, 'basic')
    expect(esConfigKey({ ...base, 'es.password': 'other' }, 'basic')).not.toBe(k)
    expect(esConfigKey(base, 'api_key')).not.toBe(k)
    expect(esConfigKey({ ...base, 'es.verify_certs': 'false' }, 'basic')).not.toBe(k)
    expect(esConfigKey({ ...base, 'es.ca_cert': '/ca.pem' }, 'basic')).not.toBe(k)
  })

  it('没带 key 的 ok（老结果）不放行', () => {
    expect(esVerifiedFor({ phase: 'ok' }, esConfigKey(base, 'basic'))).toBe(false)
    expect(esVerifiedFor({ phase: 'testing' }, esConfigKey(base, 'basic'))).toBe(false)
  })

  it('过期的回包被丢掉：改参数或者再测一次之后，旧票不再是当前的', () => {
    const seq = createProbeSequencer()
    const first = seq.begin()
    seq.invalidate()                 // 用户改了地址
    expect(seq.isCurrent(first)).toBe(false)
    const second = seq.begin()
    const third = seq.begin()        // 连点两次测试
    expect(seq.isCurrent(second)).toBe(false)
    expect(seq.isCurrent(third)).toBe(true)
  })
})

/* 2026-11-22 UI 审计 L-36：测试失败原因带码时英文界面出英文。 */
describe('esTestFailureMessage', () => {
  afterEach(() => setLang('zh'))

  it('英文界面按码取英文文案', () => {
    setLang('en')
    const msg = esTestFailureMessage({ ok: false, error: '中文原文', code: 'es_auth_failed', params: {} })
    expect(msg).not.toBe('中文原文')
    expect(msg).not.toMatch(/[\u4e00-\u9fff]/)
  })

  it('中文界面和不带码的老网关用原文', () => {
    expect(esTestFailureMessage({ ok: false, error: '中文原文', code: 'es_auth_failed' })).toBe('中文原文')
    setLang('en')
    expect(esTestFailureMessage({ ok: false, error: 'raw' })).toBe('raw')
  })
})

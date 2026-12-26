// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { describe, expect, it } from 'vitest'

import { authOf, keysClearedBy } from './es-auth'
import { EMPTY_ES } from './es-connection-state'

/*
 * API key 压过用户名密码。两种凭据并存时「测试连接」测的是一种、网关跑的是另一种，
 * 所以表单只留一种：已存 key 就显示 API key 方式，切换时清掉另一种。
 */
describe('ES auth method', () => {
  it('已存 key（打码占位也算）就是 API key 方式', () => {
    expect(authOf({ ...EMPTY_ES, 'es.api_key': '<set · 60 chars>' })).toBe('api_key')
    expect(authOf({ ...EMPTY_ES, 'es.user': 'elastic', 'es.api_key': '  ' })).toBe('basic')
  })

  it('切换时清掉另一种方式的凭据', () => {
    expect(keysClearedBy('api_key')).toEqual(['es.user', 'es.password'])
    expect(keysClearedBy('basic')).toEqual(['es.api_key'])
  })
})

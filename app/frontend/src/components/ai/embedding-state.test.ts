// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { describe, expect, it } from 'vitest'

import { embeddingSaveAllowed, withProbedDims, type EmbeddingForm } from './embedding-state'

/* 2026-11-22 UI 审计 M-24：测试竞态回滚输入；端点不可用时关不掉向量功能。 */
const form: EmbeddingForm = { model: 'bge-m3', base_url: 'http://emb/v1', api_key: '', dims: 0, enabled: true }

describe('embeddingSaveAllowed', () => {
  it('打开向量功能要先测通', () => {
    expect(embeddingSaveAllowed(form, false)).toBe(false)
    expect(embeddingSaveAllowed(form, true)).toBe(true)
  })

  it('关掉不用测通', () => {
    expect(embeddingSaveAllowed({ ...form, enabled: false }, false)).toBe(true)
  })

  it('还没加载出表单时不能存', () => {
    expect(embeddingSaveAllowed(null, true)).toBe(false)
  })
})

describe('withProbedDims', () => {
  it('只改维度，测试期间敲进去的内容保留', () => {
    const typedMeanwhile = { ...form, model: 'bge-m3-v2', api_key: 'sk-new' }
    expect(withProbedDims(typedMeanwhile, 1024)).toEqual({ ...typedMeanwhile, dims: 1024 })
  })
})

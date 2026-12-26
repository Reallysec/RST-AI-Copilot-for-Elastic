// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { describe, expect, it } from 'vitest'

import type { ApiError } from '@/lib/api'
import { isEmbedNotConfigured, toKbError } from '@/lib/kb'

function apiError(message: string, body: unknown): ApiError {
  const e = new Error(message) as ApiError
  e.status = 503
  e.body = body
  return e
}

/*
 * M-17：「向量模型未配置」按错误码认。后端三种原因的文案各不相同，原来那套英文
 * 子串匹配只认得一种；码对了，原因写成什么都该出引导提示。
 */
describe('isEmbedNotConfigured', () => {
  it.each([
    'RST_EMBED_MODEL is not set. Embedding model id is provider-specific',
    'no enabled LLM provider with an embedding model',
    '未配置向量模型：没有可用的 embedding 供应商',
  ])('recognises the code whatever the reason says: %s', (reason) => {
    const err = toKbError(apiError(reason, { detail: reason, code: 'embedding_not_configured' }))
    expect(isEmbedNotConfigured(err)).toBe(true)
  })

  it('does not fire on the old English text without the code', () => {
    const err = toKbError(apiError('embed model not configured', { detail: 'embed model not configured' }))
    expect(err.code).toBeUndefined()
    expect(isEmbedNotConfigured(err)).toBe(false)
  })

  it('keeps the message for other errors', () => {
    const err = toKbError(apiError('知识库检索失败', { detail: '知识库检索失败', code: 'kb_search_failed' }))
    expect(err).toEqual({ message: '知识库检索失败', code: 'kb_search_failed' })
    expect(isEmbedNotConfigured(err)).toBe(false)
    expect(isEmbedNotConfigured(null)).toBe(false)
  })
})

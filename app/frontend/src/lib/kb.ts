// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import type { ApiError } from '@/lib/api'

/*
 * 处置手册页的错误：文案 + 后端错误码。
 *
 * 「向量模型未配置」原来靠匹配英文原因（"embed model not configured"）认，后端
 * 三种原因（没设 RST_EMBED_MODEL、没有启用的模型供应商……）里两种对不上，
 * 引导提示就不出现。后端对这三种一律回 `code: "embedding_not_configured"`，
 * 认码不认字。
 */
export type KbError = { message: string; code?: string }

export const EMBEDDING_NOT_CONFIGURED = 'embedding_not_configured'

export function toKbError(e: unknown): KbError {
  const err = e as ApiError | null
  const body = err?.body
  const code =
    body && typeof body === 'object' && typeof (body as { code?: unknown }).code === 'string'
      ? (body as { code: string }).code
      : undefined
  return { message: err?.message ?? '', ...(code ? { code } : {}) }
}

export function isEmbedNotConfigured(err: KbError | null | undefined): boolean {
  return err?.code === EMBEDDING_NOT_CONFIGURED
}

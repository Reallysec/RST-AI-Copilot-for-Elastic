// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import type { ApiError } from '@/lib/api'

/* 平台体检的错误文案：没有 message 或 message 是空串时，用页面自己的短句。 */
export function platformErrorText(e: unknown, fallback: string): string {
  return (e as ApiError | null)?.message || fallback
}

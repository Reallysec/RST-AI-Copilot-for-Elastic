// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
/*
 * 模型供应商表单的超时（秒）。后端按 1–300 用；以前负数、0、小数原样提交
 * （2026-11-22 UI 审计 L-34）。空或不是数字回到默认 30。
 */
export const TIMEOUT_MIN = 1
export const TIMEOUT_MAX = 300
export const TIMEOUT_DEFAULT = 30

export function clampTimeout(raw: unknown): number {
  const n = Number(raw)
  if (!Number.isFinite(n) || n === 0) return TIMEOUT_DEFAULT
  return Math.min(TIMEOUT_MAX, Math.max(TIMEOUT_MIN, Math.round(n)))
}

/*
 * 编辑中的超时框（2026-11-22 复测 N-2）：每敲一下就夹值，清空会立刻跳回 30，
 * 接着输入「60」就成了「3060」再被夹成 300。所以编辑时只留数字、允许空和半截，
 * 夹值留到失焦（`clampTimeout`）和保存。
 */
export function editTimeout(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 3)
}

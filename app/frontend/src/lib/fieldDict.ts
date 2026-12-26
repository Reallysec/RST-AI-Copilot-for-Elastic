// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
/*
 * 字段字典「插入到查询」带哪个索引。
 *
 * 字段是从「扫描过的那个索引」里来的；输入框扫完之后还能改，用输入框里的值会把
 * 一个字段名配给另一个根本没有这个字段的索引。扫描结果里的 index 优先，没扫过
 * 才退回输入框。
 */
export function insertTargetIndex(scannedIndex: string | null | undefined, typed: string): string | undefined {
  return scannedIndex?.trim() || typed.trim() || undefined
}

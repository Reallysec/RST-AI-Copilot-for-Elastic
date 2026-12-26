// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
/**
 * 索引下拉框里可用键盘走到的选项，顺序和画出来的一致：自动 → 全部日志 →
 * 自由输入 → 过滤后的索引。
 *
 * 「自动」以前画了却不在这张表里，↑↓ / Enter 永远落不到它，键盘用户回不到自动。
 * 和「全部日志」一样只在没输入过滤词时出现：输了词，Enter 应该落在第一条匹配上。
 */
export function buildIndexOptions(o: {
  listboxId: string
  allowAuto: boolean
  scopeValue: string
  freeText: string
  showFreeText: boolean
  names: string[]
}): { id: string; value: string }[] {
  return [
    ...(o.allowAuto && !o.freeText ? [{ id: `${o.listboxId}-opt-auto`, value: '' }] : []),
    ...(o.scopeValue ? [{ id: `${o.listboxId}-opt-all`, value: o.scopeValue }] : []),
    ...(o.showFreeText ? [{ id: `${o.listboxId}-opt-free`, value: o.freeText }] : []),
    ...o.names.map((n) => ({ id: `${o.listboxId}-opt-${n}`, value: n })),
  ]
}

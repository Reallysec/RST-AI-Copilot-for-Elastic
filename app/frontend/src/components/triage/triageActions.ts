// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
/*
 * 分诊页处置 / 复制的几处决定，抽出来单测（页面和抽屉在 node 环境里画不全）。
 */

import { copyText } from '@/lib/clipboard'
import type { TriageStatus } from '@/lib/triageStatus'

/**
 * 这一次处置变更里，哪些聚类是「刚刚变成升级」的。
 *
 * 批量处置 N 个聚类时，推送值班的确认只问一次，问的就是这一批；原来每个聚类
 * 各弹一个 confirm。已经是升级的不再推。
 */
export function newlyEscalated<C extends { cluster_id: string }>(
  clusters: readonly C[],
  prevOf: (c: C) => TriageStatus,
  next: TriageStatus,
): C[] {
  if (next !== 'escalated') return []
  return clusters.filter((c) => prevOf(c) !== 'escalated')
}

/** 复制一段文本，返回是否真的复制成功 —— 失败时不能显示勾号。 */
export async function copyAndReport(
  text: string,
  copy: (s: string) => Promise<void> = copyText,
): Promise<boolean> {
  try {
    await copy(text)
    return true
  } catch {
    return false
  }
}

// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
/*
 * 智能查询把「这一行 / 这一轮要去哪个索引」交给下游的几处决定。
 *
 * 首页默认是自动路由，页面级的 `index` 状态在自动模式下恒为空串 —— 任何直接读它
 * 的下游（调查、解释、历史会话重跑、深链回放）都会把 `""` 发给后端。这里把每处
 * 该用哪个值写成纯函数，单测钉住。
 */

import { isMultiIndex } from '@/lib/searchScope'

/**
 * 结果表某一行的「调查 / 解释」该查哪个索引。
 *
 * 这一轮自己的索引（`turn.index`，自动路由时来自 meta 帧）是单索引就用它 ——
 * 白名单配的是这种名字；多索引或为空时退到文档自带的 `_index`（它真正所在的地方）。
 */
export function docTargetIndex(turnIndex: string, hitIndex: string | undefined | null): string {
  const turn = turnIndex.trim()
  if (turn && !isMultiIndex(turn)) return turn
  const own = (hitIndex ?? '').trim()
  return own || turn
}

/** 「送去分诊」交出去的命中：保留 `_index`，分诊页的深入调查靠它找回原始日志。 */
export function triageEnvelope(
  hits: ReadonlyArray<{ _id?: string; _index?: string; _source?: Record<string, unknown> }>,
): Array<{ _id?: string; _index?: string; _source: Record<string, unknown> }> {
  return hits.map((h) => ({
    _id: h._id,
    ...(h._index ? { _index: h._index } : {}),
    _source: h._source ?? {},
  }))
}

/**
 * 打开历史会话时，每一轮回放用哪个索引：服务端存了这一轮实际查的索引（自动路由
 * 解析后的值）就用它；老记录没存时才退回页面当前值。
 */
export function replayTurnIndex(turnIndex: string | null | undefined, pageIndex: string): string {
  return (turnIndex ?? '').trim() || pageIndex
}

export type HydratePlan =
  | { kind: 'send'; question: string; index: string }
  | { kind: 'replay'; question: string; index: string; dsl: Record<string, unknown> }
  | null

/**
 * 深链 / 历史 / 「查这个主体」交过来的一条待办怎么落地。
 *
 * 没有索引也是合法的：网关按问题自动挑（send 接受空串）。只有带了缓存 DSL 的
 * 回放需要一个确定的索引 —— 没有就退成重新生成，而不是悄悄丢掉。
 */
export function planHydrate(
  p: { question?: string; index?: string | null; dsl?: Record<string, unknown> | null } | null | undefined,
  defaultIndex: string,
): HydratePlan {
  const question = p?.question?.trim()
  if (!question) return null
  const index = (p?.index ?? defaultIndex).trim()
  if (p?.dsl && index) return { kind: 'replay', question, index, dsl: p.dsl }
  return { kind: 'send', question, index }
}

/** 负反馈里「建议 DSL」能不能提交：后端是 `suggested_dsl: dict`，只收 JSON 对象。 */
export function parseSuggestedDsl(
  raw: string,
): { ok: true; value: Record<string, unknown> | undefined } | { ok: false } {
  const text = raw.trim()
  if (!text) return { ok: true, value: undefined }
  try {
    const v: unknown = JSON.parse(text)
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      return { ok: true, value: v as Record<string, unknown> }
    }
    return { ok: false }
  } catch {
    return { ok: false }
  }
}

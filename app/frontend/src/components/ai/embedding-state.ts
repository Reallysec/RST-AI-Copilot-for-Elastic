// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
/*
 * 向量模型卡的两条判定，从 EmbeddingCard 拆出来好单测。
 */

export interface EmbeddingForm {
  model: string
  base_url: string
  api_key: string      // empty = keep stored / reuse chat provider
  dims: number
  enabled: boolean
}

/**
 * 能不能存。打开向量功能要先测通（存进一个连不上的端点，知识库会静默失效）；
 * 关掉不用 —— 端点挂了正是最想关它的时候，后端关的时候也不再探测。
 */
export function embeddingSaveAllowed(form: EmbeddingForm | null, testOk: boolean): boolean {
  if (!form) return false
  return !form.enabled || testOk
}

/**
 * 测试回来的维度写回表单。用的是「现在」的表单（函数式 setState 传进来的那份），
 * 不是发请求时抓的快照 —— 后者会把测试期间敲进去的内容整个回滚掉。
 */
export function withProbedDims(current: EmbeddingForm | null, dims: number): EmbeddingForm | null {
  return current ? { ...current, dims } : current
}

// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
/*
 * ES 未就绪横幅的复查（2026-11-22 UI 审计 M-25）。
 *
 * 以前只在壳子挂载时探一次 `/readyz`：ES 修好之后横幅不消失，要整页刷新。现在
 * 只要还没就绪就隔一段再探，一旦就绪就停 —— 就绪之后不再轮询，健康的机器上
 * 这里不产生任何请求。`/readyz` 本身失败（网关没起来）不回调，下一轮再试。
 */
export interface Readiness {
  ready: boolean
  configured: boolean
}

export const READY_RECHECK_MS = 30_000

export function watchReadiness(
  check: () => Promise<Readiness>,
  onResult: (r: Readiness) => void,
  intervalMs: number = READY_RECHECK_MS,
): () => void {
  let alive = true
  let timer: ReturnType<typeof setTimeout> | null = null
  const again = () => {
    if (alive) timer = setTimeout(run, intervalMs)
  }
  function run() {
    check()
      .then((r) => {
        if (!alive) return
        onResult(r)
        if (!r.ready) again()
      })
      .catch(again)
  }
  run()
  return () => {
    alive = false
    if (timer) clearTimeout(timer)
  }
}

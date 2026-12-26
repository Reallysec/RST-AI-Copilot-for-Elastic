// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
/*
 * 「只认最后一次发出的请求」的代次守卫。
 *
 * 结果、错误、收尾（关掉 loading）三件事都要过同一道守卫：只守结果不守收尾的话，
 * 连打关键词时先发的请求先回来会把 loading 关掉，而列表还没换成新结果 —— 空态
 * 就闪一下（分析记录页 L-9）。
 */
export async function runLatest<T>(
  counter: { current: number },
  fetcher: () => Promise<T>,
  handlers: {
    onOk: (value: T) => void
    onError: (e: unknown) => void
    /** 只在这次请求仍是最新的那一次时调用。 */
    onSettled: () => void
  },
): Promise<void> {
  const id = ++counter.current
  try {
    const v = await fetcher()
    if (id === counter.current) handlers.onOk(v)
  } catch (e) {
    if (id === counter.current) handlers.onError(e)
  } finally {
    if (id === counter.current) handlers.onSettled()
  }
}

// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import type { EsKey, EsSettings } from './es-connection-state'

/* 认证方式二选一。后端 API key 压过用户名密码，所以两种凭据不能并存：并存时测的
   是密码、跑的却是 key。切换时把另一种的字段清空（保存时一并清掉），测试接口也
   按 `auth` 只用这一种去拨。

   没选过时按已存的值推：有 key（含 .env 里的）就是 API key，和网关实际在用的一致。 */
export type EsAuth = 'basic' | 'api_key'

export function authOf(draft: EsSettings): EsAuth {
  return draft['es.api_key'].trim() ? 'api_key' : 'basic'
}

/** 切到 `next` 时要清空的字段 —— 另一种方式的凭据。 */
export function keysClearedBy(next: EsAuth): EsKey[] {
  return next === 'api_key' ? ['es.user', 'es.password'] : ['es.api_key']
}

// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { useState } from 'react'

import { api } from '@/lib/api'
import { translate } from '@/lib/i18n'
import { apiErrorMessage } from '@/locales/errors'
import { settingsCopy } from '@/locales/settings'
import { authOf, keysClearedBy, type EsAuth } from './es-auth'

/*
 * ES 连接表单的状态与纯函数 —— 从 es-connection.tsx 拆出来，让那个文件只导出组件。
 */

export const ES_KEYS = [
  'es.url', 'es.user', 'es.password', 'es.api_key', 'es.verify_certs', 'es.ca_cert',
] as const

export type EsKey = (typeof ES_KEYS)[number]
export type EsSettings = Record<EsKey, string>

export const EMPTY_ES: EsSettings = {
  'es.url': '',
  'es.user': '',
  'es.password': '',
  'es.api_key': '',
  'es.verify_certs': '',
  'es.ca_cert': '',
}

/* 证书校验的默认值必须和后端一致。后端 `_verify_certs()` 在 `RST_ES_VERIFY_CERTS`
   未设置时返回 true（校验），而空开关如果按 false（不校验）解释，就会出现「测试连接
   用不校验、实际查询用校验」的分裂：自签名 https 集群测通了，换页却处处连不上。
   所以空串在这里等同后端默认 true，让测试和线上用同一套 TLS 参数。管理员显式关掉
   （落 'false'）时才不校验。 */
export function verifyCertsOn(raw: string): boolean {
  const s = raw.trim().toLowerCase()
  return s === '' ? true : s === 'true'
}

/* 选过的方式记在这里；没选过按 `authOf` 从已存的值推（见 es-auth.ts）。 */
export function useEsAuth(draft: EsSettings, patch: (k: EsKey, v: string) => void) {
  const [chosen, setChosen] = useState<EsAuth | null>(null)
  const auth = chosen ?? authOf(draft)

  function choose(next: EsAuth) {
    if (next === auth) return
    setChosen(next)
    for (const k of keysClearedBy(next)) patch(k, '')
  }

  return { auth, choose, reset: () => setChosen(null) }
}

/* `idle` 不等于「连不上」——它是「这套参数还没验证过」。两者在界面上长得完全
   不同，混成一个 boolean 会让新装的机器一打开就红一片。

   `ok` 带着 `key`：测的是哪一套参数（见 `esConfigKey`）。保存闸只认「测通的就是
   现在要存的这套」，不认「最近一次测试是 ok」—— 后者在「点了测试、结果回来前改了
   地址」时会把没测过的地址放过去。 */
export type EsTestState =
  | { phase: 'idle' }
  | { phase: 'testing' }
  | { phase: 'ok'; key?: string; cluster_name?: string; version?: string; can_list_indices?: boolean }
  | { phase: 'failed'; error: string }

/** 一套连接参数的指纹：地址 + 认证方式 + 凭据 + TLS。任何一项变了就是另一套。 */
export function esConfigKey(draft: EsSettings, auth: EsAuth): string {
  return JSON.stringify([
    draft['es.url'].trim(),
    auth,
    auth === 'basic' ? draft['es.user'] : '',
    auth === 'basic' ? draft['es.password'] : '',
    auth === 'api_key' ? draft['es.api_key'] : '',
    verifyCertsOn(draft['es.verify_certs']),
    draft['es.ca_cert'].trim(),
  ])
}

/** 这次测试结果是否证明了 `key` 这套参数能连通。 */
export function esVerifiedFor(test: EsTestState, key: string): boolean {
  return test.phase === 'ok' && test.key === key
}

/**
 * 只认最后一次发出的探测。`begin()` 拿一张票，结果回来时 `isCurrent(票)` 为假就
 * 丢掉；`invalidate()` 让所有在途的票作废（改了参数时调）。
 */
export function createProbeSequencer() {
  let seq = 0
  return {
    begin: () => ++seq,
    invalidate: () => { seq += 1 },
    isCurrent: (ticket: number) => ticket === seq,
  }
}

type EsTestResponse = Awaited<ReturnType<typeof api.testEsConnection>>

/** 失败原因：带码时按界面语言取文案（英文界面不再露中文），老网关不带码退回原文。 */
export function esTestFailureMessage(r: EsTestResponse): string {
  const fallback = r.error || translate(settingsCopy, 'errConnect')
  return apiErrorMessage({ detail: fallback, code: r.code, params: r.params }, fallback)
}

export function useEsProbe() {
  const [test, setTest] = useState<EsTestState>({ phase: 'idle' })
  // 每个表单一个序号器，整个生命周期不换。
  const [seq] = useState(createProbeSequencer)

  /** `key` 是这次测的那套参数的指纹（`esConfigKey`），测通后记进 `ok` 里。 */
  async function probe(req: Parameters<typeof api.testEsConnection>[0], key?: string) {
    const ticket = seq.begin()
    setTest({ phase: 'testing' })
    try {
      const r = await api.testEsConnection(req)
      if (!seq.isCurrent(ticket)) return
      setTest(r.ok ? { phase: 'ok', ...r, key } : { phase: 'failed', error: esTestFailureMessage(r) })
    } catch (e) {
      if (!seq.isCurrent(ticket)) return
      // 探活本身失败（网关不可达 / 无管理员权限）跟「集群连不上」是两回事，
      // 但对操作者是同一句话：这套参数现在不能用。
      setTest({ phase: 'failed', error: e instanceof Error ? e.message : String(e) })
    }
  }

  /** 用当前 draft 探一次。 */
  function probeDraft(draft: EsSettings, auth: EsAuth) {
    return probe({
      url: draft['es.url'],
      auth,
      user: draft['es.user'],
      password: draft['es.password'],
      api_key: draft['es.api_key'],
      verify_certs: verifyCertsOn(draft['es.verify_certs']),
      ca_cert: draft['es.ca_cert'],
    }, esConfigKey(draft, auth))
  }

  /** 参数改了：在途的测试作废，回到「没验证过」。 */
  function invalidate() {
    seq.invalidate()
    setTest({ phase: 'idle' })
  }

  return { test, setTest, probe, probeDraft, invalidate }
}

/* 调用方要先问「有没有话要说」再决定给不给容器 —— `<EsTestNotice/>` 这个元素
   本身永远是真值，直接塞进条件里会画出一条空面板。 */
export function hasEsNotice(test: EsTestState): boolean {
  return test.phase === 'failed' || (test.phase === 'ok' && test.can_list_indices === false)
}

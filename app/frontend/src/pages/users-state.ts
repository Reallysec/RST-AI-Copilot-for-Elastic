// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
/*
 * 用户页的几条判定，从 UsersPage 拆出来好单测（2026-11-22 UI 审计 H-10 / M-21 /
 * M-22 / L-35）。
 */

/**
 * 弹窗表单的草稿绑在「为谁打开」上。弹窗组件常驻不卸载，草稿要是不跟着换，
 * 给 A 重置密码填的明文会原样出现在给 B 的弹窗里（H-10），取消掉的新建表单
 * 下次打开还在（M-21）。
 *
 * `key` 为 null 表示关着：关的时候不清（不然退场动画里能看到表单被清空的一闪），
 * 下一次以任何 key 打开时才换成空白草稿 —— 包括关掉后对同一个人再打开。
 */
export interface KeyedDraft<T> {
  key: string | null
  value: T
}

export function draftFor<T>(cur: KeyedDraft<T>, key: string | null, blank: T): KeyedDraft<T> {
  if (cur.key === key) return cur
  if (key === null) return { key: null, value: cur.value }
  return { key, value: blank }
}

/** 角色下拉能不能动。自己那一行不能：降级自己之后连改回来的入口都没有（M-22）。 */
export function roleEditable(username: string, myName: string): boolean {
  return !myName || username !== myName
}

/** 是不是在给自己重置密码 —— 后端会撤掉这个账号的全部会话，包括当前这个（L-35）。 */
export function isSelfReset(target: string | null, myName: string): boolean {
  return !!target && !!myName && target === myName
}

// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
/* 基线规则的判定算子 / 缺失兜底的显示名（2026-11-22 复测 N-6）。
 *
 * 规则表的「判定」列和编辑框的两个下拉以前直接显示 `expect_empty`、`gte`、
 * `error`。值仍是原始 key（提交给后端的就是它），这里只管显示；不认识的原样
 * 返回，后端以后加算子时不会变成空白。缺失兜底的落点就是判定结果，所以复用
 * `verdictLabel()`。 */

import { translate } from '@/lib/i18n'
import { baselineCopy, type BaselineKey } from '@/locales/baseline'
import { verdictLabel } from './verdictStyle'

const OPERATOR_KEY: Record<string, BaselineKey> = {
  expect_empty: 'opExpectEmpty',
  expect_nonempty: 'opExpectNonempty',
  equals: 'opEquals',
  not_equals: 'opNotEquals',
  gte: 'opGte',
  lte: 'opLte',
  manual_review: 'opManualReview',
  eol: 'opEol',
}

export function operatorLabel(op: string): string {
  const key = OPERATOR_KEY[op]
  return key ? translate(baselineCopy, key) : op
}

export function onMissingLabel(v: string): string {
  return verdictLabel(v)
}

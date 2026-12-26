// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
/*
 * 资产 / 身份 CSV 导入之后要做的事。
 *
 * 卡片顶上那排「数据源 可用 / 不可用」只在挂载时读一次；第一次导入资产台账之后
 * 它还写着「不可用」，直到刷新整页。导入成功后先重读数据源状态，再通知页面
 * （页面刷新台账列表和汇总）。
 */
export function afterCsvImport(reloadSources: () => void, onImported?: () => void): () => void {
  return () => {
    reloadSources()
    onImported?.()
  }
}

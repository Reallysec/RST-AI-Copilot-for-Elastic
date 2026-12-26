// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.

/* 全站数据表的共同设置：紧凑、有行线、列不能拖动或改宽。 */
export const GRID_LAYOUT = {
  dense: true,
  rowBorder: true,
  columnsResizable: false,
  columnsMovable: false,
} as const

/** 表格放在 Frame 里时，首尾两列的内边距和卡头对齐。 */
export const GRID_EDGE = 'first:ps-(--frame-panel-header-px) last:pe-(--frame-panel-header-px)'

// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
/*
 * 首页「初始配置」清单的收起状态。单独一个文件：组件文件只导出组件（Fast
 * Refresh 的要求），外壳的 ES 横幅也要读它。
 *
 * 「稍后」只在这个浏览器标签页里收起，下次打开还会出现 —— 和 ES 首次配置弹窗的
 * 「稍后配置」同一个口径。
 */
const DISMISS_KEY = 'rst.setupChecklist.dismissed'

/** 外壳的 ES 横幅要知道清单是否还在首页上：清单收起后，横幅得接手提醒。 */
export const SETUP_CHECKLIST_DISMISSED_EVENT = 'rst-setup-checklist-dismissed'

export function readDismissed(): boolean {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === '1'
  } catch {
    return false
  }
}

/** 记下收起并通知外壳。 */
export function markDismissed(): void {
  try {
    sessionStorage.setItem(DISMISS_KEY, '1')
  } catch {
    /* private mode: dismissed for this render only */
  }
  window.dispatchEvent(new Event(SETUP_CHECKLIST_DISMISSED_EVENT))
}

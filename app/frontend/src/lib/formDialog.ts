// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
/*
 * 填表弹窗的开关规则：点遮罩不关。
 *
 * 处置手册的上传框、基线规则的编辑框里都是成段手打的内容，误点一下遮罩整篇正文
 * 就没了。Esc、右上角的关闭和「取消」仍然能关 —— 那几下是有意的。
 */
export type DialogChangeReason = string | undefined

export function formDialogOpenChange(
  setOpen: (open: boolean) => void,
): (open: boolean, details?: { reason?: DialogChangeReason }) => void {
  return (open, details) => {
    if (!open && details?.reason === 'outside-press') return
    setOpen(open)
  }
}

import { isValidElement, type ReactElement } from 'react'
import { describe, expect, it } from 'vitest'

import { AlertDialogContent, AlertDialogOverlay } from '@/components/ui/alert-dialog'

/*
 * 2026-11-22 复测 N-4：从调查弹窗里弹出的「推送值班？」确认框没有遮罩。
 * Base UI 默认不渲染嵌套弹窗的 Backdrop，要 forceRender。
 */
describe('AlertDialogOverlay', () => {
  it('forces the backdrop even when the confirm is nested in another dialog', () => {
    const el = AlertDialogOverlay({}) as ReactElement<{ forceRender?: boolean }>
    expect(isValidElement(el)).toBe(true)
    expect(el.props.forceRender).toBe(true)
  })

  it('AlertDialogContent always mounts the overlay', () => {
    const portal = AlertDialogContent({}) as ReactElement<{ children: ReactElement[] }>
    const [overlay] = portal.props.children
    expect(overlay.type).toBe(AlertDialogOverlay)
  })
})

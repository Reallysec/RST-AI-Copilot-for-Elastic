// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import type { ReactNode } from "react"
import {
  Frame,
  FrameFooter,
  FrameHeader,
  FramePanel,
  FrameTitle,
} from "@/components/reui/frame"

import { cn } from "@/lib/utils"
import { Separator } from "@/components/ui/separator"
import { HintTip } from "@/components/hint-tip"

/*
 * 一张卡装一列条目：卡头、条目、可选卡脚，条目之间用虚线隔开。
 * 知识库的文档和检索命中、态势页的四张排行都用它，所以行里的内容全是插槽。
 */
export type EntityRow = {
  id: string
  /** 行首的图标 / 图标砖。 */
  icon?: ReactNode
  title: ReactNode
  /** 标题下面那行小字：id、片段数、时间之类。 */
  meta?: ReactNode
  /** 行尾：按钮、Badge。 */
  action?: ReactNode
  /** 整行之下的一块内容：药丸、可展开正文。 */
  body?: ReactNode
}

export function EntityList({
  title,
  hint,
  rows,
  footer,
  className,
}: {
  title?: ReactNode
  /** 标题旁的小问号。 */
  hint?: string
  rows: EntityRow[]
  footer?: ReactNode
  className?: string
}) {
  return (
    <Frame dense className={cn("@container w-full", className)}>
      {(title || hint) && (
        <FrameHeader className="gap-0.5">
          {title && (
            <FrameTitle className="flex items-center gap-1.5 text-balance">
              {title}
              {hint ? <HintTip text={hint} /> : null}
            </FrameTitle>
          )}
        </FrameHeader>
      )}

      <FramePanel className="flex flex-1 flex-col gap-2.5">
        <ul className="flex flex-col">
          {rows.map((row, index) => (
            <li key={row.id}>
              <div className="flex items-start gap-2.5">
                {row.icon}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-foreground text-sm font-medium">{row.title}</div>
                  {row.meta && (
                    <div className="text-muted-foreground text-xs">{row.meta}</div>
                  )}
                </div>
                {row.action}
              </div>
              {row.body && <div className="mt-3">{row.body}</div>}
              {index < rows.length - 1 ? (
                <Separator className="my-3.5 w-auto border-t border-dashed bg-transparent" />
              ) : null}
            </li>
          ))}
        </ul>
      </FramePanel>

      {footer && <FrameFooter>{footer}</FrameFooter>}
    </Frame>
  )
}

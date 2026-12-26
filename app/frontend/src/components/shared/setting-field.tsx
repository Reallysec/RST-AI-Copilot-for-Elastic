// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import type { ReactNode } from 'react'

import { HintTip } from '@/components/hint-tip'
import { Badge, type BadgeProps } from '@/components/reui/badge'
import { FieldDescription, FieldLabel, FieldTitle } from '@/components/ui/field'
import { cn } from '@/lib/utils'

/*
 * 设置页的一行：左边名称和说明，右边控件；窄的时候上下排。
 * 外面要有 `FieldGroup`，断点按它的宽度算，不按视口。
 */
export function SettingField({
  title, description, hint, badge, children, last = false, labelFor, titleId, contentClassName,
}: {
  title: string
  /** 只放状态和格式要求这类信息。标题说得清的，不用再解释一遍。 */
  description?: string
  /** 隐含行为写在标题旁的小问号里，不占一行。 */
  hint?: string
  badge?: { label: string; variant: BadgeProps['variant'] }
  children: ReactNode
  last?: boolean
  labelFor?: string
  /** 控件没有单个可关联的输入框时用：标题带上 id，控件用 aria-labelledby 指回来。 */
  titleId?: string
  contentClassName?: string
}) {
  return (
    <div
      role="group"
      className={cn(
        'flex flex-col gap-x-8 gap-y-2.5 p-4 @md/field-group:flex-row @md/field-group:justify-between',
        // 有说明时左边是两行，跟控件顶端对齐；只有标题时居中。
        !description && '@md/field-group:items-center',
        !last && 'border-b',
      )}
    >
      <div className="min-w-0 @md/field-group:max-w-sm @md/field-group:flex-1">
        <div className="flex flex-wrap items-center gap-2">
          {labelFor ? <FieldLabel htmlFor={labelFor}>{title}</FieldLabel> : <FieldTitle id={titleId}>{title}</FieldTitle>}
          {hint && <HintTip text={hint} />}
          {badge && <Badge variant={badge.variant}>{badge.label}</Badge>}
        </div>
        {description && <FieldDescription className="mt-1! text-xs">{description}</FieldDescription>}
      </div>
      <div className={cn('flex w-full min-w-0 flex-col gap-1 leading-snug @md/field-group:flex-1', contentClassName)}>
        {children}
      </div>
    </div>
  )
}

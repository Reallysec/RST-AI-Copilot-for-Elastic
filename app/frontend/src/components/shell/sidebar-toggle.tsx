// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { HugeiconsIcon } from '@hugeicons/react'
import { ArrowLeft01Icon, ArrowRight01Icon } from '@hugeicons/core-free-icons'

import { Button } from '@/components/ui/button'
import { useSidebar } from '@/components/ui/sidebar'
import { useT } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { shellCopy } from '@/locales/shell'

/* 骑在侧栏边线上的收起 / 展开按钮。只在桌面出现：手机上侧栏是抽屉，
   由顶栏左侧的按钮打开。 */
export function SidebarToggle() {
  const t = useT(shellCopy)
  const { open, toggleSidebar } = useSidebar()
  const label = open ? t('collapseNav') : t('expandNav')
  return (
    <Button
      type="button"
      variant="outline"
      size="icon-xs"
      aria-label={label}
      aria-expanded={open}
      title={label}
      onClick={toggleSidebar}
      className={cn(
        'fixed top-1/2 z-30 hidden -translate-x-1/2 rounded-full bg-background text-muted-foreground md:inline-flex dark:bg-background',
        'transition-[left] duration-200 ease-linear',
        open ? 'left-(--sidebar-width)' : 'left-(--sidebar-width-icon)',
      )}
    >
      <HugeiconsIcon icon={open ? ArrowLeft01Icon : ArrowRight01Icon} strokeWidth={2} aria-hidden="true" />
    </Button>
  )
}

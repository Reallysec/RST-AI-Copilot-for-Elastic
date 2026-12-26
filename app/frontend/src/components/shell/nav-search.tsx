// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { HugeiconsIcon } from '@hugeicons/react'
import { Search01Icon } from '@hugeicons/core-free-icons'

import { HistoryButton } from '@/components/shell/history-button'
import { Kbd } from '@/components/ui/kbd'
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar'
import { useT } from '@/lib/i18n'
import { modKeyCombo } from '@/lib/platformKey'
import { shellCopy } from '@/locales/shell'

/* 命令面板监听的就是这个快捷键；这里补发一次按键，打开方式只有一条。 */
function openCommandPalette() {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }))
}

/* 侧栏第一行：命令面板入口和查询历史。侧栏收起时上下排。 */
export function NavSearch() {
  const t = useT(shellCopy)
  return (
    <SidebarMenu className="flex-row items-center gap-1 group-data-[collapsible=icon]:flex-col">
      <SidebarMenuItem className="min-w-0 flex-1">
        <SidebarMenuButton
          variant="outline"
          tooltip={t('searchPlaceholder')}
          data-testid="command-palette-trigger"
          aria-keyshortcuts="Meta+K Control+K"
          onClick={openCommandPalette}
          className="text-muted-foreground"
        >
          <HugeiconsIcon icon={Search01Icon} strokeWidth={2} aria-hidden="true" />
          <span className="flex-1">{t('searchPlaceholder')}</span>
          <Kbd className="group-data-[collapsible=icon]:hidden">{modKeyCombo('K')}</Kbd>
        </SidebarMenuButton>
      </SidebarMenuItem>
      <SidebarMenuItem>
        <HistoryButton />
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

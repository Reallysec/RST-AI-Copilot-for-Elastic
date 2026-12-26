// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader } from '@/components/ui/sidebar'

import { NavHelp } from './nav-help'
import { NavMenu } from './nav-menu'
import { NavSearch } from './nav-search'

/* 顶栏横贯全宽，侧栏从顶栏下沿开始，所以高度要减掉顶栏那一截。 */
export function AppSidebar() {
  return (
    <Sidebar collapsible="icon" className="top-(--header-height) h-[calc(100svh-var(--header-height))]!">
      <SidebarHeader className="px-4 pt-4 pb-1">
        <NavSearch />
      </SidebarHeader>
      <SidebarContent className="px-2">
        <NavMenu />
      </SidebarContent>
      <SidebarFooter className="px-4 pb-3">
        <NavHelp />
      </SidebarFooter>
    </Sidebar>
  )
}

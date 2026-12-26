// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { Link, useLocation } from '@tanstack/react-router'

import {
  SidebarGroup, SidebarGroupLabel, SidebarMenu, SidebarMenuButton, SidebarMenuItem,
} from '@/components/ui/sidebar'
import { useT } from '@/lib/i18n'
import { shellCopy } from '@/locales/shell'

import { NAV_GROUPS, NAV_SECONDARY, type NavGroup } from './data'
import { isNavActive } from './nav-active'

/* 侧栏的全部分组：业务分组在前，「管理」在最后。 */
const GROUPS: NavGroup[] = [...NAV_GROUPS, { id: 'admin', label: 'groupAdmin', items: NAV_SECONDARY }]

export function NavMenu() {
  const t = useT(shellCopy)
  const { pathname } = useLocation()

  return GROUPS.map((g) => (
    <SidebarGroup key={g.id}>
      {g.label && (
        <SidebarGroupLabel className="group-data-[collapsible=icon]:hidden">{t(g.label)}</SidebarGroupLabel>
      )}
      <SidebarMenu>
        {g.items.map((item) => (
          <SidebarMenuItem key={item.id}>
            <SidebarMenuButton
              isActive={isNavActive(pathname, item)}
              tooltip={t(item.label)}
              render={<Link to={item.href} />}
            >
              {item.icon}
              <span>{t(item.label)}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </SidebarGroup>
  ))
}

// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'

import { Logo, ProductMark } from '@/components/Logo'
import { Badge } from '@/components/reui/badge'
import { HeaderUser, LanguageToggle, ThemeToggle } from '@/components/shell/header-controls'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { useT } from '@/lib/i18n'
import { isSyncDegraded, SYNC_HEALTH_EVENT, syncWarning } from '@/lib/syncHealth'
import { shellCopy } from '@/locales/shell'

/* 顶栏：左边是产品身份，右边是语言、明暗、账号。当前在哪一页由侧栏高亮说明，
   这里不重复。下边线算在 --header-height 以内，按这个变量算高度的页面才不会
   多出 1px 的滚动条。 */
export function AppHeader() {
  const t = useT(shellCopy)
  return (
    <header className="sticky top-0 z-50 box-border flex h-(--header-height) shrink-0 items-center gap-2 border-b bg-background px-4">
      <SidebarTrigger className="-ml-1 md:hidden" aria-label={t('menu')} />
      <Link
        to="/"
        aria-label="RST AI Copilot for Elastic"
        className="flex min-w-0 items-center rounded-md outline-none hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Logo height={24} />
        <span aria-hidden="true" className="mx-3 h-4 w-px bg-border" />
        <ProductMark size={20} className="shrink-0" />
        {/* 手机上放不下产品名，产品标已经够认。 */}
        <span aria-hidden="true" className="ml-2 hidden truncate text-13 font-medium tracking-tight sm:block">
          AI Copilot for Elastic
        </span>
      </Link>
      <div className="ml-auto flex items-center gap-1">
        <SyncHealthChip />
        <LanguageToggle />
        <ThemeToggle />
        <HeaderUser />
      </div>
    </header>
  )
}

/* 只在跨设备同步失败时出现。 */
function SyncHealthChip() {
  const t = useT(shellCopy)
  const [degraded, setDegraded] = useState(isSyncDegraded())
  useEffect(() => {
    const h = () => setDegraded(isSyncDegraded())
    window.addEventListener(SYNC_HEALTH_EVENT, h)
    return () => window.removeEventListener(SYNC_HEALTH_EVENT, h)
  }, [])
  if (!degraded) return null
  return (
    <Badge variant="warning-light" className="hidden sm:inline-flex" title={syncWarning(t('syncScope'))}>
      <span className="block size-1.5 rounded-full bg-current" aria-hidden="true" />
      {t('notSynced')}
    </Badge>
  )
}

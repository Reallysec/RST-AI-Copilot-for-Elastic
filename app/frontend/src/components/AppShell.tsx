// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { Link, Outlet, useLocation } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { ArrowRight01Icon } from '@hugeicons/core-free-icons'

import { api } from '@/lib/api'
import { UpgradeHost } from '@/components/license/upgrade-dialog'
import { useIsAdmin } from '@/hooks/useGate'
import { readDismissed, SETUP_CHECKLIST_DISMISSED_EVENT } from '@/components/home/setup-checklist-state'
import { syncHistoryFromServer } from '@/lib/history'
import { useT } from '@/lib/i18n'
import { syncPrefsFromServer } from '@/lib/prefs'
import { CommandPalette } from '@/components/CommandPalette'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { HistoryDrawer } from '@/components/HistoryDrawer'
import { EsSetupDialog } from '@/components/settings/EsSetupDialog'
import { AppHeader } from '@/components/shell/app-header'
import { AppSidebar } from '@/components/shell/app-sidebar'
import { SidebarToggle } from '@/components/shell/sidebar-toggle'
import { UpdateNotice } from '@/components/shell/update-notice'
import { TopProgressBar } from '@/components/shell/top-progress-bar'
import { watchReadiness } from '@/components/shell/readiness'
import { Button } from '@/components/ui/button'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { Toaster } from '@/components/ui/sonner'
import { shellCopy } from '@/locales/shell'

/*
 * 应用外壳：顶栏横贯全宽，侧栏和正文在它下面左右排。
 *
 * 侧栏底色就是正文底色，靠一条边线分开；选中行是主色混 5% 的薄底。ES 没配好的
 * 引导放在正文顶上，命令面板和历史抽屉也挂在这里。
 */
const SHELL_SIZES = {
  '--header-height': '50px',
  '--sidebar-width': '260px',
  '--sidebar-width-icon': '62px',
} as CSSProperties

export function AppShell() {
  const { pathname } = useLocation()

  useEffect(() => {
    // Pull cross-device history + UI prefs from the server into the local cache.
    void syncHistoryFromServer()
    void syncPrefsFromServer()
  }, [])

  return (
    <SidebarProvider
      style={SHELL_SIZES}
      className="flex-col [--sidebar-accent-foreground:var(--color-primary)] [--sidebar-accent:color-mix(in_oklab,var(--color-primary)_5%,transparent)] [--sidebar:var(--color-background)]"
    >
      {/* Outside the sidebar and the inset: the bar is fixed to the viewport
          and reports on the app, not on one column. */}
      <TopProgressBar />

      <AppHeader />

      <div className="flex min-w-0 flex-1">
        <AppSidebar />
        <SidebarToggle />

        {/* `min-w-0` 传进来而不是改 CLI 拥有的 `ui/sidebar.tsx`：flex 子项默认
            `min-width:auto`，宽表格会把内容列撑到比栏还宽，整页横滚。给回宽度
            控制权之后，表格在自己的滚动区里滚。 */}
        <SidebarInset className="min-w-0">
          <div className="flex min-w-0 flex-1 flex-col gap-4 p-4">
            <UpgradeHost />
            <EsUnconfiguredBanner />
            {/* The boundary sits HERE, around the outlet, not around the router.
                A fallback replaces its children, so a boundary up there blanks
                the whole shell for the length of a chunk fetch.

                包在外面的 `Suspense` 拆了：路由器自己管每条路由的 chunk 等待（见
                router.tsx 里的 `defaultPendingComponent`，同样是 null：顶部进度条
                已经在报这段等待，空列中间闪 150ms 的 loader 只像卡顿）。 */}
            <ErrorBoundary resetKey={pathname}>
              <Outlet />
            </ErrorBoundary>
          </div>
        </SidebarInset>
      </div>

      <UpdateNotice />
      <HistoryDrawer />
      <CommandPalette />
      {/* Mounted here rather than at the router root: the shell is the one place
          every signed-in screen passes through. */}
      <Toaster position="bottom-center" />
    </SidebarProvider>
  )
}

/*
 * 首次安装引导。ES 连不上时，产品里几乎每个页面都会空着或报错，而原因只有一个
 * 且只有一个地方能改 —— 与其让客户挨个页面猜，不如在壳子上直接说这一句并给出
 * 入口。`/readyz` 免鉴权免 license 闸，所以刚装完、还没激活的机器也答得出来。
 *
 * 没就绪时隔一段复查、换页时也立刻复查一次，就绪就停（UI 审计 M-25）：以前只在
 * 挂载时探一次，ES 修好之后横幅一直挂着，要整页刷新才消失。就绪之后不再轮询。
 */
function EsUnconfiguredBanner() {
  const t = useT(shellCopy)
  const loc = useLocation()
  const isAdmin = useIsAdmin()
  const [notReady, setNotReady] = useState(false)
  const [configured, setConfigured] = useState(true)
  const [checklistDismissed, setChecklistDismissed] = useState(readDismissed)
  useEffect(() => {
    const onDismiss = () => setChecklistDismissed(true)
    window.addEventListener(SETUP_CHECKLIST_DISMISSED_EVENT, onDismiss)
    return () => window.removeEventListener(SETUP_CHECKLIST_DISMISSED_EVENT, onDismiss)
  }, [])
  /* 从没配过 = 新装的机器 → 直接弹配置框，那是使用前的必答题。
     配过但此刻不通 → 只挂横幅：客户在弹框里也修不好 ES，却会被挡住去激活页。 */
  const [setupOpen, setSetupOpen] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  /* 就绪时这个 key 不变，effect 不重跑（不轮询、换页也不探）；没就绪时它跟着
     路由变，换一页就立刻复查一次 —— 从设置页存完配置出来，横幅当场就没了。 */
  const recheckKey = notReady ? loc.pathname : 'ready'
  useEffect(() => {
    /* `/readyz` 这个请求本身失败 = 网关没起来，不是 ES 连不上；下面那条横幅只讲
       后者，套上去会把人指去改集群地址。watchReadiness 对失败不回调，什么都不显示。 */
    return watchReadiness(api.ready, (r) => {
      setNotReady(!r.ready)
      setConfigured(r.configured)
      setSetupOpen(!r.ready && !r.configured)
    })
  }, [recheckKey])

  if (setupOpen && !dismissed) {
    return (
      <EsSetupDialog
        open
        onClose={() => {
          setSetupOpen(false)
          setDismissed(true)
        }}
      />
    )
  }

  // 设置页上不显示 —— 人已经站在能修的地方了，再挂一条横幅只是占地方。
  if (!notReady || loc.pathname.startsWith('/settings')) return null
  /* 首页上管理员已经有「初始配置」清单，ES 那一项说的是同一件事、给的是同一个
     入口（清单只在没配过时列 ES 为待配置）—— 两处同时出现只是重复。配过但此刻
     不通的情况清单不管，横幅照挂；清单被「稍后」收起后，横幅接手提醒。 */
  if (loc.pathname === '/' && isAdmin && !configured && !checklistDismissed) return null
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 rounded-lg border border-warning/30 bg-warning/5 px-4 py-3"
    >
      <span className="block size-1.5 shrink-0 rounded-full bg-warning" aria-hidden="true" />
      <p className="flex-1 text-13 leading-[1.6] text-warning-foreground">{t('esNotReady')}</p>
      <Button variant="outline" size="sm" nativeButton={false} render={<Link to="/settings" />}>
        {t('goConfigure')}
        <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} className="size-3" />
      </Button>
    </div>
  )
}

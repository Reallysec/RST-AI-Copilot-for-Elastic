// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'

import { Badge } from '@/components/reui/badge'
import { Frame, FrameHeader, FramePanel, FrameTitle } from '@/components/reui/frame'
import { Button } from '@/components/ui/button'
import { useIsAdmin } from '@/hooks/useGate'
import { api } from '@/lib/api'
import { useT } from '@/lib/i18n'
import { componentsCopy } from '@/locales/components'
import { markDismissed, readDismissed } from './setup-checklist-state'

/*
 * 首页给管理员的「初始配置」。一键安装（deploy.sh 不提问）之后，数据源、大模型、
 * license 都要在网页里配；这一条把三件事和去处列出来。
 *
 * 只有数据源和大模型是必需的：两项都完成就整块消失。license 不导入就是开源版，
 * 所以未激活时显示「可选」，不挡着卡片消失（和 Splunk / QRadar 一致）。
 *
 * 取不到的那一项按「已完成」算：宁可少提醒一次，也不要对着一台配好的机器一直喊。
 * 「稍后」的收起状态见 setup-checklist-state.ts。
 */
const ACTIVATED = new Set(['valid', 'expiring', 'grace'])

/** license 为 null：这份构建不含企业版模块，没有激活这一步。 */
type Done = { es: boolean; llm: boolean; license: boolean | null }

export function SetupChecklist() {
  const t = useT(componentsCopy)
  const isAdmin = useIsAdmin()
  const [done, setDone] = useState<Done | null>(null)
  const [dismissed, setDismissed] = useState(readDismissed)

  useEffect(() => {
    if (!isAdmin || dismissed) return
    let alive = true
    Promise.all([
      api.ready().then((r) => r.configured, () => true),
      api.llmProviders().then((r) => r.providers.some((p) => p.enabled), () => true),
      api.licenseStatus().then((r) => (r.can_activate === false ? null : ACTIVATED.has(r.status)), () => true),
    ]).then(([es, llm, license]) => {
      if (alive) setDone({ es, llm, license })
    })
    return () => {
      alive = false
    }
  }, [isAdmin, dismissed])

  if (!isAdmin || dismissed || !done) return null
  if (done.es && done.llm) return null
  const count = Number(done.es) + Number(done.llm) + Number(done.license)

  const status = (ok: boolean, optional = false) => (
    <Badge size="sm" variant={ok ? 'success-light' : optional ? 'secondary' : 'warning-light'}>
      {ok ? t('setupDone') : optional ? t('setupOptional') : t('setupTodo')}
    </Badge>
  )
  const steps = [
    { title: t('setupEsTitle'), href: '/settings', status: status(done.es) },
    { title: t('setupLlmTitle'), href: '/ai-settings', status: status(done.llm) },
    ...(done.license === null ? [] : [
      { title: t('setupLicTitle'), href: '/license', status: status(done.license, true) },
    ]),
  ]

  function dismiss() {
    markDismissed()
    setDismissed(true)
  }

  return (
    <Frame dense className="@container w-full">
      <FrameHeader className="flex-row items-center justify-between gap-2">
        <FrameTitle>
          {t('setupTitle')}
          <span className="ms-2 text-xs font-normal text-muted-foreground">
            {t('setupProgress', { done: count, total: steps.length })}
          </span>
        </FrameTitle>
        <Button variant="ghost" size="sm" onClick={dismiss}>
          {t('setupLater')}
        </Button>
      </FrameHeader>
      <FramePanel className="p-0">
        <ol className="-mr-px -mb-px grid @lg:grid-cols-3">
          {steps.map((step, i) => (
            <li
              key={step.href}
              className="relative flex flex-col gap-1 border-r border-b px-5 py-4 transition-colors hover:bg-accent/40 has-focus-visible:bg-accent/40"
            >
              <div className="mb-1 flex items-center justify-between gap-2 text-sm text-muted-foreground tabular-nums">
                {i + 1}
                {step.status}
              </div>
              <Link to={step.href} className="text-sm font-medium outline-none after:absolute after:inset-0">
                {step.title}
              </Link>
            </li>
          ))}
        </ol>
      </FramePanel>
    </Frame>
  )
}

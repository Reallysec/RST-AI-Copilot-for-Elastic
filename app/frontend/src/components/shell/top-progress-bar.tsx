// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { useEffect, useState } from 'react'
import { useRouterState } from '@tanstack/react-router'

import { cn } from '@/lib/utils'

/*
 * 换页时视口顶部那条细线。路由器自己知道有没有页面在加载，直接读它的状态。
 * 很快就到的页面（缓存里的 chunk）不显示，免得每点一下都闪。
 */
const SHOW_AFTER_MS = 120
const LEAVE_MS = 250

export function TopProgressBar() {
  const loading = useRouterState({ select: (s) => s.isLoading })
  const [stage, setStage] = useState<'hidden' | 'running' | 'leaving'>('hidden')

  useEffect(() => {
    if (loading) {
      const id = window.setTimeout(() => setStage('running'), SHOW_AFTER_MS)
      return () => window.clearTimeout(id)
    }
    setStage((s) => (s === 'running' ? 'leaving' : s))
    const id = window.setTimeout(() => setStage('hidden'), LEAVE_MS)
    return () => window.clearTimeout(id)
  }, [loading])

  if (stage === 'hidden') return null
  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none fixed inset-x-0 top-0 z-[100] h-0.5 origin-left bg-primary',
        stage === 'running' ? 'animate-route-progress' : 'opacity-0 transition-opacity duration-200',
      )}
    />
  )
}

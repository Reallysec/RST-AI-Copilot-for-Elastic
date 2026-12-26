// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { createFileRoute } from '@tanstack/react-router'

import { NotifyPage } from '@/pages/NotifyPage'

export const NOTIFY_TABS = ['targets', 'deliveries', 'smtp', 'feishu', 'audit'] as const
export type NotifyTab = (typeof NOTIFY_TABS)[number]

/** `?tab=audit` 让别的页面（审计、AI 设置）能直接把人带到对应的页签。 */
export interface NotifySearch {
  tab?: NotifyTab
}

export const Route = createFileRoute('/_app/notify')({
  validateSearch: (search: Record<string, unknown>): NotifySearch => ({
    tab: NOTIFY_TABS.includes(search.tab as NotifyTab) ? (search.tab as NotifyTab) : undefined,
  }),
  component: NotifyPage,
})

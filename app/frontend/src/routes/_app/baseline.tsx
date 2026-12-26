// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { createFileRoute } from '@tanstack/react-router'

import { BaselinePage } from '@/pages/BaselinePage'

export const Route = createFileRoute('/_app/baseline')({
  component: BaselinePage,
})

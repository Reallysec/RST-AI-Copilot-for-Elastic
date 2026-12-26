// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { HugeiconsIcon } from '@hugeicons/react'
import {
  Clock01Icon, Key01Icon, LinkSquare02Icon, SquareLock02Icon,
} from '@hugeicons/core-free-icons'

import { ProductMark } from '@/components/Logo'
import { Button } from '@/components/ui/button'
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { UPGRADE_NEEDED_EVENT, type UpgradeNeededDetail } from '@/lib/api'
import { useLang, useT } from '@/lib/i18n'
import { upgradeCopy, type UpgradeKey } from '@/locales/upgrade'

/*
 * 升级弹窗：说清楚要的是哪个功能，给两条路（导入许可、申请试用）。
 *
 * 全站只挂一个（AppShell 里的 <UpgradeHost/>），谁要弹就 openUpgrade(...)（lib/entitlements）。
 */

export function UpgradeHost() {
  const t = useT(upgradeCopy)
  const prefix = useLang() === 'en' ? '/en' : ''
  const navigate = useNavigate()
  const [detail, setDetail] = useState<UpgradeNeededDetail | null>(null)
  // 打开时焦点落在主操作上。默认会落到第一个可聚焦元素，也就是试用外链，看上去像被选中了。
  const primary = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const h = (e: Event) => setDetail((e as CustomEvent<UpgradeNeededDetail>).detail)
    window.addEventListener(UPGRADE_NEEDED_EVENT, h)
    return () => window.removeEventListener(UPGRADE_NEEDED_EVENT, h)
  }, [])

  const target = detail?.feature ?? 'sso_oidc'
  const title = t('needEnt', { feature: t(`fName_${target}` as UpgradeKey) })
  const description = t(`fDesc_${target}` as UpgradeKey)

  function go(hash?: string) {
    setDetail(null)
    void navigate({ to: '/license', hash })
  }

  return (
    <Dialog open={detail !== null} onOpenChange={(o) => !o && setDetail(null)}>
      <DialogContent className="max-h-[88vh] gap-5 overflow-y-auto sm:max-w-md" initialFocus={primary}>
        <DialogHeader className="pr-8">
          <div className="mb-1 flex items-center gap-2 text-muted-foreground" aria-hidden="true">
            <ProductMark size={20} />
            <HugeiconsIcon icon={SquareLock02Icon} strokeWidth={2} className="size-4" />
          </div>
          <DialogTitle className="leading-snug">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>

        <ul className="divide-y rounded-lg border">
          <li className="flex gap-3 px-4 py-3">
            <HugeiconsIcon icon={Key01Icon} strokeWidth={2} aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <div>
              <p className="font-medium">{t('noteImport')}</p>
              <p className="text-xs leading-relaxed text-muted-foreground">{t('noteImportDesc')}</p>
            </div>
          </li>
          <li>
            <a
              href={`https://reallysec.com${prefix}/products/elastic-ai-copilot/trial`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex gap-3 rounded-b-lg px-4 py-3 outline-none transition-colors hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <HugeiconsIcon icon={Clock01Icon} strokeWidth={2} aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <div className="flex-1">
                <p className="font-medium">{t('noteTrial')}</p>
                <p className="text-xs leading-relaxed text-muted-foreground">{t('noteTrialDesc')}</p>
              </div>
              <HugeiconsIcon icon={LinkSquare02Icon} strokeWidth={2} aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
            </a>
          </li>
        </ul>

        <DialogFooter className="sm:items-center">
          <div className="flex gap-4 sm:mr-auto">
            <Button type="button" variant="link" size="sm" className="px-0" onClick={() => go('editions')}>
              {t('compare')}
            </Button>
            <Button
              variant="link"
              size="sm"
              className="px-0"
              nativeButton={false}
              render={<a href={`https://reallysec.com${prefix}/contact`} target="_blank" rel="noreferrer" />}
            >
              {t('contactSales')}
            </Button>
          </div>
          <DialogClose render={<Button type="button" variant="outline" />}>{t('cancel')}</DialogClose>
          <Button ref={primary} type="button" onClick={() => go()}>{t('importLicense')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

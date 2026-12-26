// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { CheckIcon, ChevronDownIcon, Download01Icon, Loading03Icon, Upload01Icon } from '@hugeicons/core-free-icons'
import { GatedButton } from '@/components/gated-button'
import { api, type ApiError } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Pill } from '@/components/ui/Pill'
import { useT, translate } from '@/lib/i18n'
import { assetIdentityCopy, type AssetIdentityKey } from '@/locales/assetIdentity'
import { afterCsvImport } from '@/lib/enrichStatus'

/*
 * 资产 / 身份 CSV 导入弹窗。
 *
 * 原来是页面最底部的一张卡：两行上传（资产表、用户表）各带一行列名、一个内部
 * 索引名，顶上再常驻一排「探测到的源」。这一页没有别的主操作，入口却沉在最下面。
 * 现在入口是页头的「导入 CSV」，弹窗里先用分段控件选资产或身份，默认视图只有
 * 「选择文件」和「下载模板」；列名、写入的索引、数据源状态收进「技术细节」。
 */

export type CsvKind = 'assets' | 'identities'

const KINDS: Array<{ id: CsvKind; label: AssetIdentityKey }> = [
  { id: 'assets', label: 'tabAssets' },
  { id: 'identities', label: 'tabIdentities' },
]

const COLUMNS: Record<CsvKind, string> = {
  assets: 'name, host, ip, criticality, category, owner, department',
  identities: 'name, user, criticality, category, owner, department',
}

const TARGET_INDEX: Record<CsvKind, string> = {
  assets: '.rst_copilot_assets',
  identities: '.rst_copilot_identities',
}

// Downloadable templates — headers match the backend column whitelist exactly,
// with example rows the customer overwrites. Leading BOM so Excel reads the
// Chinese as UTF-8 instead of mojibake.
function sampleFor(kind: CsvKind): string {
  return kind === 'assets'
    ? 'name,host,ip,criticality,category,owner,department\n' +
        translate(assetIdentityCopy, 'csvSampleAssets')
    : 'name,user,criticality,category,owner,department\n' +
        translate(assetIdentityCopy, 'csvSampleIdentities')
}

function downloadSample(kind: CsvKind) {
  const blob = new Blob(['﻿' + sampleFor(kind)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = kind === 'assets' ? 'rst-assets-sample.csv' : 'rst-identities-sample.csv'
  a.click()
  URL.revokeObjectURL(url)
}

export function AssetCsvDialog({
  open,
  onOpenChange,
  initialKind = 'assets',
  onImported,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 打开时默认选中的一段，跟着页面当前看的列表走。 */
  initialKind?: CsvKind
  onImported?: () => void
}) {
  const t = useT(assetIdentityCopy)
  const kindLabelId = useId()
  const [kind, setKind] = useState<CsvKind>(initialKind)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [sources, setSources] = useState<Record<string, boolean> | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const loadSources = useCallback(() => {
    api.enrichmentStatus().then((r) => setSources(r.sources)).catch(() => {})
  }, [])

  // 每次打开都回到页面当前的那一类，清掉上一次的结果。
  useEffect(() => {
    if (!open) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset the form each time the dialog opens
    setKind(initialKind)
    setResult(null)
    setErr(null)
    loadSources()
  }, [open, initialKind, loadSources])

  // 导入成功后数据源状态要跟着变（第一次导入资产台账后「不可用」→「可用」）。
  const handleImported = afterCsvImport(loadSources, onImported)

  async function onFile(file: File) {
    setBusy(true)
    setErr(null)
    setResult(null)
    try {
      const text = await file.text()
      const fn = kind === 'assets' ? api.enrichmentUploadAssets : api.enrichmentUploadIdentities
      const r = await fn(text)
      setResult(t('csvImported', { n: r.indexed }))
      handleImported()
    } catch (e) {
      setErr((e as ApiError).message || t('csvErrImport'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('importCsv')}</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <div className="space-y-1.5">
            <span id={kindLabelId} className="text-sm font-medium">{t('csvKind')}</span>
            <ButtonGroup aria-labelledby={kindLabelId}>
              {KINDS.map((k) => (
                <Button
                  key={k.id}
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-pressed={kind === k.id}
                  disabled={busy}
                  onClick={() => {
                    setKind(k.id)
                    setResult(null)
                    setErr(null)
                  }}
                  className="aria-pressed:bg-muted aria-pressed:font-semibold aria-pressed:text-foreground"
                >
                  {t(k.label)}
                </Button>
              ))}
            </ButtonGroup>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* A <button> inside a <label> swallows the label's activation, so the
                picker is opened from a ref — same pattern as LicensePage. */}
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void onFile(f)
                e.target.value = '' // allow re-upload of the same file
              }}
            />
            <GatedButton
              gate="admin"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
              data-testid="asset-import-pick"
            >
              {busy
                ? <HugeiconsIcon icon={Loading03Icon} strokeWidth={2} className="size-3.5 animate-spin" />
                : <HugeiconsIcon icon={Upload01Icon} strokeWidth={2} className="size-3.5" />}
              {t('csvPickFile')}
            </GatedButton>
            <Button variant="ghost" size="sm" onClick={() => downloadSample(kind)}>
              <HugeiconsIcon icon={Download01Icon} strokeWidth={2} className="size-3.5" />
              {t('csvDownloadSample')}
            </Button>
          </div>

          {result && (
            <p role="status" className="inline-flex items-center gap-1 text-xs text-success">
              <HugeiconsIcon icon={CheckIcon} strokeWidth={2} className="size-3.5" aria-hidden="true" /> {result}
            </p>
          )}
          {err && <p role="alert" className="text-xs text-destructive">{err}</p>}

          <Collapsible>
            <CollapsibleTrigger
              render={<Button type="button" variant="ghost" size="sm" data-testid="asset-import-details" />}
              className="group -ms-2 text-muted-foreground"
            >
              <HugeiconsIcon
                icon={ChevronDownIcon}
                strokeWidth={2}
                aria-hidden="true"
                className="size-4 transition-transform group-data-[panel-open]:rotate-180"
              />
              {t('csvDetails')}
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-2 pt-2 text-xs text-muted-foreground">
              <p>{t('csvDesc')}</p>
              <p className="font-mono">{t('csvColumns', { cols: COLUMNS[kind] })}</p>
              <p className="font-mono">{t('csvTargetIndex', { index: TARGET_INDEX[kind] })}</p>
              {sources && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span>{t('csvSources')}</span>
                  {Object.entries(sources).map(([k, v]) => (
                    <Pill key={k} tone={v ? 'blue' : 'gray'}>
                      {k} {v ? t('csvAvailable') : t('csvUnavailable')}
                    </Pill>
                  ))}
                </div>
              )}
            </CollapsibleContent>
          </Collapsible>
        </div>
      </DialogContent>
    </Dialog>
  )
}

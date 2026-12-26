// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { useEffect, useId, useState } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import {
  AiBrain01Icon, AlertCircleIcon, CheckmarkCircle02Icon, ChevronDownIcon, Delete02Icon,
  Loading03Icon, PlugSocketIcon, PlusIcon, RefreshCwIcon, Settings01Icon,
} from '@hugeicons/core-free-icons'
import { toast } from 'sonner'

import { GateNotice, GatedButton } from '@/components/gated-button'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { Alert, AlertDescription } from '@/components/reui/alert'
import { Badge } from '@/components/reui/badge'
import { Frame, FrameFooter, FrameHeader, FramePanel, FrameTitle } from '@/components/reui/frame'
import { IconTile } from '@/components/reui/icon-tile'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle,
} from '@/components/ui/item'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { useT, translate } from '@/lib/i18n'
import { aiSettingsCopy, type AiSettingsKey } from '@/locales/aiSettings'
import { HintTip } from '@/components/hint-tip'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { commonCopy } from '@/locales/common'
import { clampTimeout, editTimeout } from './providers-state'

/*
 * 模型路由 —— 一列 provider，按顺序故障转移。
 *
 * 版式是「一行一个端点 + 健康状态 + 开关」的设置列表：
 * 每个 provider 收成一行 `Item`，行上只放身份（id）、状态和开关，展开才是编辑表单。
 * 原来七个字段是七个常驻的裸 `<input>`，四个 provider 就是二十八个输入框铺满一屏，
 * 谁在跑、谁挂了要从一个 2px 的色点上读。
 *
 * 顶上那排指标卡搬到了 `AiOpsOverview`，
 * 这张卡只管「一列可编辑的 provider」。
 */

interface DraftProvider {
  id: string
  model: string
  kind: string  // 'openai' | 'azure'
  api_version: string  // azure only
  base_url: string
  enabled: boolean
  tags: string
  // 编辑中可以是空串或半截数字；失焦和保存时才夹到 1–300（N-2）。
  timeout_s: number | string
  reasoning: string  // auto | off | low | high
  reasoning_family: string  // '' = auto | vllm
  ca_bundle: string  // 网关容器内的 CA 证书路径
  tls_verify: boolean
  api_key: string  // empty = keep existing
  api_key_last4?: string
  consec_failures?: number
  last_ok_at?: number | string | null
  last_error?: string | null
  // Marks new rows that need a real api_key on save.
  is_new?: boolean
}

function hasKey(d: DraftProvider): boolean {
  return d.api_key.trim() !== '' || !!d.api_key_last4
}

function isFailing(d: DraftProvider): boolean {
  return (d.consec_failures ?? 0) >= 1
}

export function ProvidersCard() {
  const t = useT(aiSettingsCopy)
  const [drafts, setDrafts] = useState<DraftProvider[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // 展开的是哪几行。新加的行默认展开 —— 它一个字段都没填。
  const [openRows, setOpenRows] = useState<Set<number>>(new Set())
  // 待确认移除的那一行；原来是 window.confirm（UI 审计 L-34）。
  const [removeIdx, setRemoveIdx] = useState<number | null>(null)
  const c = useT(commonCopy)

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const r = await api.llmProviders()
      setDrafts(
        r.providers.map((p) => ({
          id: p.id,
          model: p.model,
          kind: p.kind || 'openai',
          api_version: p.api_version || '',
          base_url: p.base_url,
          enabled: p.enabled,
          tags: (p.tags || []).join(','),
          timeout_s: p.timeout_s ?? 30,
          reasoning: p.reasoning || 'auto',
          reasoning_family: p.reasoning_family || '',
          ca_bundle: p.ca_bundle || '',
          tls_verify: p.tls_verify !== false,
          api_key: '',
          api_key_last4: p.api_key_last4,
          consec_failures: p.consec_failures,
          last_ok_at: p.last_ok_at,
          last_error: p.last_error,
        })),
      )
      setOpenRows(new Set())
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  async function reload() {
    setLoading(true)
    setError(null)
    try {
      await api.llmReload()
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  async function onSave() {
    if (!drafts) return
    setSaving(true)
    setError(null)
    try {
      const payload = drafts.map((d) => ({
        id: d.id.trim(),
        kind: d.kind || 'openai',
        // Only send api_version for azure; keep openai entries clean.
        ...(d.kind === 'azure' ? { api_version: d.api_version.trim() } : {}),
        base_url: d.base_url.trim(),
        api_key: d.api_key,  // empty preserved by backend if existing
        model: d.model.trim(),
        enabled: d.enabled,
        tags: d.tags.split(',').map((t) => t.trim()).filter(Boolean),
        timeout_s: clampTimeout(d.timeout_s),
        reasoning: d.reasoning || 'auto',
        reasoning_family: d.reasoning_family,
        ca_bundle: d.ca_bundle.trim(),
        tls_verify: d.tls_verify,
      }))
      await api.llmProvidersSave({ providers: payload })
      toast.success(t('prSaved'))
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  function patch(idx: number, partial: Partial<DraftProvider>) {
    setDrafts((prev) => (prev ? prev.map((d, i) => (i === idx ? { ...d, ...partial } : d)) : prev))
  }

  function addProvider() {
    const next: DraftProvider = {
      id: '',
      model: '',
      kind: 'openai',
      api_version: '',
      base_url: '',
      enabled: true,
      tags: '',
      timeout_s: 30,
      reasoning: 'auto',
      reasoning_family: '',
      ca_bundle: '',
      tls_verify: true,
      api_key: '',
      is_new: true,
    }
    const list = [...(drafts ?? []), next]
    setDrafts(list)
    setOpenRows((prev) => new Set(prev).add(list.length - 1))
  }

  function removeProvider(idx: number) {
    if (!drafts) return
    setDrafts(drafts.filter((_, i) => i !== idx))
    setOpenRows(new Set())
  }

  function toggleRow(idx: number) {
    setOpenRows((prev) => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load on mount
    load()
  }, [])

  return (
    <>
      <Frame dense className="w-full min-w-0">
        {/* `flex-wrap` 是承重的：标题列是唯一能伸缩的子项，不给 wrap 窄屏下会被压扁。 */}
        <FrameHeader className="flex-row flex-wrap items-center justify-between gap-3 pb-[calc(var(--frame-panel-header-py)+2px)]">
          <FrameTitle className="flex items-center gap-1.5 text-balance">
            {t('prTitle')}
            <HintTip text={t('prDesc')} />
          </FrameTitle>
          <div className="flex shrink-0 items-center gap-3 pt-0.5">
            <GatedButton
              gate="admin"
              variant="ghost"
              size="sm"
              onClick={() => void reload()}
              disabled={loading || saving}
            >
              <HugeiconsIcon
                icon={RefreshCwIcon}
                strokeWidth={2}
                className={cn('size-3.5', loading && 'animate-spin')}
              />
              {t('prReload')}
            </GatedButton>
          </div>
        </FrameHeader>

        <FramePanel className="p-0">
          {/* 下面每一行都还能改（草稿是本地状态），但保存要管理员 —— 不在这儿
              说一句，非管理员会改完一圈才发现存不了。 */}
          <GateNotice gate="admin" className="px-4 pt-3" />
          {error && (
            <div className="p-4">
              <Alert variant="destructive">
                <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} className="size-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            </div>
          )}

          {drafts && drafts.length === 0 && (
            <div className="p-4">
              <Alert variant="warning">
                <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} className="size-4" />
                <AlertDescription>
                  <p>
                    {t('prEmpty')}
                  </p>
                </AlertDescription>
              </Alert>
            </div>
          )}

          {drafts?.map((d, i) => (
            <ProviderRow
              key={i}
              draft={d}
              open={openRows.has(i)}
              onToggleOpen={() => toggleRow(i)}
              onPatch={(partial) => patch(i, partial)}
              onRemove={() => setRemoveIdx(i)}
            />
          ))}
        </FramePanel>

        <FrameFooter className="flex-row flex-wrap items-center justify-between gap-3">
          <GatedButton gate="admin" variant="ghost" size="sm" data-testid="providers-add" onClick={addProvider} disabled={saving}>
            <HugeiconsIcon icon={PlusIcon} strokeWidth={2} className="size-3.5" />
            {t('prAdd')}
          </GatedButton>
          <GatedButton gate="admin" className="rounded-full" size="sm" data-testid="providers-save" onClick={() => void onSave()} disabled={saving || !drafts}>
            <HugeiconsIcon
              icon={saving ? Loading03Icon : CheckmarkCircle02Icon}
              strokeWidth={2}
              className={cn('size-3.5', saving && 'animate-spin')}
            />
            {saving ? t('prSaving') : t('prSaveReload')}
          </GatedButton>
        </FrameFooter>
      </Frame>

      <AlertDialog open={removeIdx !== null} onOpenChange={(v) => !v && setRemoveIdx(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('prRemoveAria', { name: (removeIdx !== null && drafts?.[removeIdx]?.id) || '' })}
            </AlertDialogTitle>
            <AlertDialogDescription>{t('prConfirmRemove')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{c('cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const idx = removeIdx
                setRemoveIdx(null)
                if (idx !== null) removeProvider(idx)
              }}
            >
              {t('prRemove')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

/* ---------------- 一行一个 provider ---------------- */

function statusBadge(d: DraftProvider) {
  const tr = (k: AiSettingsKey, v?: Record<string, string | number>) =>
    translate(aiSettingsCopy, k, v)
  if (d.is_new) return { variant: 'primary-light' as const, label: tr('prUnsaved') }
  if (!d.enabled) return { variant: 'secondary' as const, label: tr('prDisabled') }
  if (!hasKey(d)) return { variant: 'warning-light' as const, label: tr('prNoKey') }
  if (isFailing(d))
    return {
      variant: 'destructive-light' as const,
      label: tr('prFailing', { n: d.consec_failures ?? 0 }),
    }
  return { variant: 'success-light' as const, label: tr('prOk') }
}

function ProviderRow({
  draft,
  open,
  onToggleOpen,
  onPatch,
  onRemove,
}: {
  draft: DraftProvider
  open: boolean
  onToggleOpen: () => void
  onPatch: (partial: Partial<DraftProvider>) => void
  onRemove: () => void
}) {
  const t = useT(aiSettingsCopy)
  const status = statusBadge(draft)

  // 行根自带 `@container`：行内的响应式按这张卡的宽度算，不按窗口。
  return (
    <div className="@container border-b border-border last:border-b-0">
      <Item variant="outline" className="border-0">
        <ItemMedia variant="icon" className="translate-y-0! self-center!">
          <IconTile variant="soft" size="default">
            <HugeiconsIcon icon={AiBrain01Icon} strokeWidth={2} aria-hidden="true" />
          </IconTile>
        </ItemMedia>

        <ItemContent className="min-w-0 gap-1">
          <ItemTitle className="min-w-0 gap-2">
            <span className="min-w-0 truncate font-mono">
              {draft.id || <span className="text-muted-foreground">{t('prUnnamed')}</span>}
            </span>
            <Badge size="sm" variant={status.variant}>{status.label}</Badge>
          </ItemTitle>
          <ItemDescription className="min-w-0 truncate font-mono text-xs">
            {draft.model || t('prNoModel')} · {draft.base_url || t('prNoBaseUrl')}
          </ItemDescription>
        </ItemContent>

        <ItemActions className="gap-1 self-start @md:self-center">
          <Switch
            checked={draft.enabled}
            onCheckedChange={(v) => onPatch({ enabled: v })}
            aria-label={t('prEnableAria', { name: draft.id || t('prThisProvider') })}
          />
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t(open ? 'prCollapse' : 'prExpand', { name: draft.id || t('prThisProvider') })}
            aria-expanded={open}
            onClick={onToggleOpen}
          >
            <HugeiconsIcon icon={Settings01Icon} strokeWidth={2} className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground hover:text-destructive"
            title={t('prRemove')}
            aria-label={t('prRemoveAria', { name: draft.id || t('prThisProvider') })}
            onClick={onRemove}
          >
            <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} className="size-3.5" />
          </Button>
        </ItemActions>
      </Item>

      {isFailing(draft) && draft.last_error && !open && (
        <p className="truncate px-4 pb-3 font-mono text-xs text-destructive">
          {draft.last_error}
        </p>
      )}

      {open && <ProviderEditor draft={draft} onPatch={onPatch} />}
    </div>
  )
}

function ProviderEditor({
  draft,
  onPatch,
}: {
  draft: DraftProvider
  onPatch: (partial: Partial<DraftProvider>) => void
}) {
  const t = useT(aiSettingsCopy)
  const azure = draft.kind === 'azure'
  const REASONING_LABEL: Record<string, string> = {
    auto: t('prReasoningAuto'), off: t('prReasoningOff'), low: t('prReasoningLow'), high: t('prReasoningHigh'),
  }
  const listId = useId()
  // 字段 id 不能拿 provider id 拼：新加的几行 id 都是空串，label 会互相串台。
  const uid = useId()
  // 「测试连接」= 网关替你 GET {base_url}/models；拿到的模型名喂给模型输入框的下拉。
  const [testing, setTesting] = useState(false)
  const [test, setTest] = useState<
    { ok: boolean; models?: string[]; model_listed?: boolean | null; error?: string } | null
  >(null)

  async function runTest() {
    setTesting(true)
    setTest(null)
    try {
      const r = await api.llmProviderTest({
        id: draft.id.trim(),
        kind: draft.kind || 'openai',
        ...(azure ? { api_version: draft.api_version.trim() } : {}),
        base_url: draft.base_url.trim(),
        api_key: draft.api_key,
        model: draft.model.trim(),
        ca_bundle: draft.ca_bundle.trim(),
        tls_verify: draft.tls_verify,
      })
      setTest(r)
    } catch (e) {
      setTest({ ok: false, error: e instanceof Error ? e.message : String(e) })
    } finally {
      setTesting(false)
    }
  }

  return (
    <div className="grid gap-4 bg-muted/30 px-4 pb-4 pt-1 @md:grid-cols-2">
      <Field>
        <FieldLabel htmlFor={`${uid}-kind`}>{t('prFieldKind')}</FieldLabel>
        <Select value={draft.kind} onValueChange={(v) => onPatch({ kind: v ?? 'openai' })}>
          <SelectTrigger id={`${uid}-kind`} aria-label={t('prKindAria')}>
            <SelectValue>{(v) => (v === 'azure' ? 'azure' : t('prOpenaiCompatible'))}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="openai">{t('prOpenaiCompatible')}</SelectItem>
            <SelectItem value="azure">azure</SelectItem>
          </SelectContent>
        </Select>
      </Field>

      <Field>
        <FieldLabel htmlFor={`${uid}-id`}>Provider ID</FieldLabel>
        <Input
          id={`${uid}-id`}
          value={draft.id}
          onChange={(e) => onPatch({ id: e.target.value })}
          placeholder="ark-primary"
          className="font-mono text-xs"
        />
      </Field>

      {azure && (
        <Field>
          <FieldLabel htmlFor={`${uid}-ver`}>{t('prFieldApiVersion')}</FieldLabel>
          <Input
            id={`${uid}-ver`}
            value={draft.api_version}
            onChange={(e) => onPatch({ api_version: e.target.value })}
            placeholder="2024-06-01"
            className="font-mono text-xs"
          />
        </Field>
      )}

      <Field className="@md:col-span-2">
        <FieldLabel htmlFor={`${uid}-url`}>Base URL</FieldLabel>
        <Input
          id={`${uid}-url`}
          value={draft.base_url}
          onChange={(e) => onPatch({ base_url: e.target.value })}
          placeholder={
            azure
              ? t('azureUrlPlaceholder')
              : 'https://api.example.com/v1'
          }
          className="font-mono text-xs"
        />
      </Field>

      <Field className="@md:col-span-2">
        <FieldLabel htmlFor={`${uid}-model`}>
          {azure ? t('prFieldDeployment') : t('prFieldModel')}
        </FieldLabel>
        <Input
          id={`${uid}-model`}
          value={draft.model}
          onChange={(e) => onPatch({ model: e.target.value })}
          placeholder={azure ? t('prDeploymentPlaceholder') : t('prModelPlaceholder')}
          className="font-mono text-xs"
          list={test?.models?.length ? listId : undefined}
          autoComplete="off"
        />
        {/* 原生 datalist：有列表就给下拉，仍可自由输入（平台别名不一定都在列表里）。 */}
        {test?.models?.length ? (
          <datalist id={listId}>
            {test.models.map((m) => <option key={m} value={m} />)}
          </datalist>
        ) : null}
      </Field>

      <Field className="@md:col-span-2">
        <FieldLabel htmlFor={`${uid}-key`}>API Key</FieldLabel>
        <Input
          id={`${uid}-key`}
          type="password"
          value={draft.api_key}
          onChange={(e) => onPatch({ api_key: e.target.value })}
          placeholder={
            draft.is_new
              ? t('prKeyPasteNew')
              : draft.api_key_last4
                ? t('prKeyKeep', { last4: draft.api_key_last4 })
                : t('prKeyRequired')
          }
          className="font-mono text-xs"
        />
      </Field>

      {/* CA / 跳过校验 / 标签 / 超时 / 推理两项都是少数部署才动的，收进「高级」。
          已经关了证书校验的行默认展开 —— 那条警告不能被折叠藏起来。 */}
      <Collapsible defaultOpen={!draft.tls_verify} className="@md:col-span-2">
        <CollapsibleTrigger
          render={<Button type="button" variant="ghost" size="sm" data-testid="provider-advanced" />}
          className="group -ms-2 text-muted-foreground"
        >
          <HugeiconsIcon
            icon={ChevronDownIcon}
            strokeWidth={2}
            aria-hidden="true"
            className="size-4 transition-transform group-data-[panel-open]:rotate-180"
          />
          {t('prAdvanced')}
        </CollapsibleTrigger>
        <CollapsibleContent className="grid gap-4 pt-3 @md:grid-cols-2">
          <Field className="@md:col-span-2">
            <FieldLabel htmlFor={`${uid}-ca`} className="inline-flex items-center gap-1">
              {t('prFieldCa')}
              <HintTip text={t('prCaHint')} />
            </FieldLabel>
            <Input
              id={`${uid}-ca`}
              value={draft.ca_bundle}
              onChange={(e) => onPatch({ ca_bundle: e.target.value })}
              placeholder="/app/state/certs/ca.pem"
              className="font-mono text-xs"
            />
          </Field>

          <div className="flex flex-col gap-2 @md:col-span-2">
            <label className="inline-flex items-center gap-2 text-sm">
              <Switch
                checked={!draft.tls_verify}
                onCheckedChange={(v) => onPatch({ tls_verify: !v })}
                aria-label={t('prTlsSkip')}
              />
              {t('prTlsSkip')}
            </label>
            {!draft.tls_verify && (
              <Alert variant="destructive">
                <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} className="size-4" />
                <AlertDescription>
                  <p>{t('prTlsSkipWarn')}</p>
                </AlertDescription>
              </Alert>
            )}
          </div>

          <Field>
            <FieldLabel htmlFor={`${uid}-tags`}>{t('prFieldTags')}</FieldLabel>
            <Input
              id={`${uid}-tags`}
              value={draft.tags}
              onChange={(e) => onPatch({ tags: e.target.value })}
              placeholder={t('prTagsPlaceholder')}
              className="font-mono text-xs"
            />
          </Field>

          <Field>
            <FieldLabel htmlFor={`${uid}-timeout`}>{t('prFieldTimeout')}</FieldLabel>
            <Input
              id={`${uid}-timeout`}
              type="text"
              inputMode="numeric"
              placeholder="30"
              value={draft.timeout_s}
              onChange={(e) => onPatch({ timeout_s: editTimeout(e.target.value) })}
              onBlur={(e) => onPatch({ timeout_s: clampTimeout(e.target.value) })}
              className="font-mono text-xs"
            />
          </Field>

          <Field>
            <FieldLabel htmlFor={`${uid}-reasoning`} className="inline-flex items-center gap-1">
              {t('prFieldReasoning')}
              <HintTip text={t('prReasoningHint')} />
            </FieldLabel>
            <Select value={draft.reasoning} onValueChange={(v) => onPatch({ reasoning: v ?? 'auto' })}>
              <SelectTrigger id={`${uid}-reasoning`} aria-label={t('prFieldReasoning')}>
                <SelectValue>{(v) => REASONING_LABEL[String(v)] ?? t('prReasoningAuto')}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">{t('prReasoningAuto')}</SelectItem>
                <SelectItem value="off">{t('prReasoningOff')}</SelectItem>
                <SelectItem value="low">{t('prReasoningLow')}</SelectItem>
                <SelectItem value="high">{t('prReasoningHigh')}</SelectItem>
              </SelectContent>
            </Select>
          </Field>

          <Field>
            <FieldLabel htmlFor={`${uid}-family`} className="inline-flex items-center gap-1">
              {t('prFieldFamily')}
              <HintTip text={t('prFamilyHint')} />
            </FieldLabel>
            <Select
              value={draft.reasoning_family || 'auto'}
              onValueChange={(v) => onPatch({ reasoning_family: !v || v === 'auto' ? '' : v })}
            >
              <SelectTrigger id={`${uid}-family`} aria-label={t('prFieldFamily')}>
                <SelectValue>
                  {(v) => (v === 'vllm' ? t('prFamilyVllm') : v && v !== 'auto' ? String(v) : t('prFamilyAuto'))}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">{t('prFamilyAuto')}</SelectItem>
                <SelectItem value="vllm">{t('prFamilyVllm')}</SelectItem>
                {/* yml 里手工配了别的家族（如 dashscope），保留它，别被下拉悄悄改掉。 */}
                {draft.reasoning_family && draft.reasoning_family !== 'vllm' && (
                  <SelectItem value={draft.reasoning_family}>{draft.reasoning_family}</SelectItem>
                )}
              </SelectContent>
            </Select>
          </Field>
        </CollapsibleContent>
      </Collapsible>

      <div className="flex flex-col gap-2 @md:col-span-2">
        <div>
          <GatedButton
            gate="admin"
            variant="outline"
            size="sm"
            onClick={() => void runTest()}
            disabled={testing || !draft.base_url.trim()}
          >
            <HugeiconsIcon
              icon={testing ? Loading03Icon : PlugSocketIcon}
              strokeWidth={2}
              className={cn('size-3.5', testing && 'animate-spin')}
            />
            {testing ? t('prTesting') : t('prTest')}
          </GatedButton>
        </div>
        {test && (
          <Alert variant={test.ok ? (test.model_listed === false ? 'warning' : 'success') : 'destructive'}>
            <HugeiconsIcon
              icon={test.ok ? CheckmarkCircle02Icon : AlertCircleIcon}
              strokeWidth={2}
              className="size-4"
            />
            <AlertDescription>
              {test.ok ? (
                <>
                  <p>{t('prTestOk', { n: test.models?.length ?? 0 })}</p>
                  {test.model_listed === false && (
                    <p>{t('prTestModelMissing', { model: draft.model.trim() })}</p>
                  )}
                </>
              ) : (
                <p className="break-all">{t('prTestFail', { err: test.error ?? '' })}</p>
              )}
            </AlertDescription>
          </Alert>
        )}
      </div>

      {isFailing(draft) && draft.last_error && (
        <div className="@md:col-span-2">
          <Alert variant="destructive">
            <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} className="size-4" />
            <AlertDescription>
              <p>{t('prLastError', { err: draft.last_error })}</p>
            </AlertDescription>
          </Alert>
        </div>
      )}
    </div>
  )
}

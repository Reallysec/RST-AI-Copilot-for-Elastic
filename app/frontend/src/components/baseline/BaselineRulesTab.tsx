// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { useEffect, useId, useState, type ReactNode } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { AlertCircleIcon, ChevronDownIcon, Delete02Icon, PencilIcon, PlusIcon } from '@hugeicons/core-free-icons'
import { GatedButton } from '@/components/gated-button'
import { HintTip } from '@/components/hint-tip'
import { ButtonGroup } from '@/components/ui/button-group'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { api, type ApiError, type BaselineRuleDoc } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Frame, FramePanel } from '@/components/reui/frame'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Select as UiSelect,
  SelectContent as UiSelectContent,
  SelectItem as UiSelectItem,
  SelectTrigger as UiSelectTrigger,
  SelectValue as UiSelectValue,
} from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { cn } from '@/lib/utils'
import { useLang, useT } from '@/lib/i18n'
import { baselineCopy } from '@/locales/baseline'
import { commonCopy } from '@/locales/common'
import { severityLabel } from '@/lib/severity'
import { onMissingLabel, operatorLabel } from '@/components/baseline/ruleLabels'
import { formDialogOpenChange } from '@/lib/formDialog'
import { BlockError, BlockLoading } from '@/components/shared/block-states'

const OPERATORS = [
  'expect_empty',
  'expect_nonempty',
  'equals',
  'not_equals',
  'gte',
  'lte',
  'manual_review',
  'eol',
] as const

type Operator = (typeof OPERATORS)[number]

const SEVERITIES = ['low', 'medium', 'high', 'critical'] as const

const ON_MISSING = ['pass', 'fail', 'error'] as const

/** equals / not_equals / gte / lte / expect_empty / expect_nonempty compare a field. */
function operatorNeedsField(op: string): boolean {
  return ['equals', 'not_equals', 'gte', 'lte', 'expect_empty', 'expect_nonempty'].includes(op)
}
/** equals / not_equals / gte / lte also need an expected value. */
function operatorNeedsExpected(op: string): boolean {
  return ['equals', 'not_equals', 'gte', 'lte'].includes(op)
}
/** Every operator except manual_review requires a collect query. */
function operatorNeedsQuery(op: string): boolean {
  return op !== 'manual_review'
}

export function BaselineRulesTab() {
  const t = useT(baselineCopy)
  const c = useT(commonCopy)
  const [rules, setRules] = useState<BaselineRuleDoc[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<{ rule: BaselineRuleDoc | null; creating: boolean } | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  /* 内置规则库 127 条，一路滚到底才能找到某一条。过滤在前端做 —— 整份规则本来
     就已经全量取回来了，加一次请求没有意义。 */
  const [q, setQ] = useState('')

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const r = await api.baselineRules()
      setRules(r.rules)
    } catch (e) {
      setError((e as ApiError).message || t('errLoadRules'))
    } finally {
      setLoading(false)
    }
  }

  // 规则标题/分类/整改由后端按 rst_lang 出中文或英文：切语言要重取，否则
  // 表里还是旧语言，编辑保存时旧语言的文字会被当成新语言写回去。
  const lang = useLang()
  useEffect(() => {
    void load()
  }, [lang])

  async function handleDelete(ruleId: string) {
    setError(null)
    try {
      await api.baselineDeleteRule(ruleId)
      setConfirmDelete(null)
      await load()
    } catch (e) {
      setError((e as ApiError).message || t('errDelete'))
    }
  }

  const needle = q.trim().toLowerCase()
  const shown = needle
    ? rules.filter((r) =>
        `${r.rule_id} ${r.title} ${r.category} ${r.platform ?? ''}`.toLowerCase().includes(needle),
      )
    : rules

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          <span className="shrink-0 text-xs text-muted-foreground">
            {q.trim()
              ? t('rulesCountFiltered', { shown: shown.length, total: rules.length })
              : t('rulesCountAll', { n: rules.length })}
          </span>
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('rulesFilterPlaceholder')}
            aria-label={t('rulesFilterAria')}
            className="h-8 w-64"
          />
        </div>
        <GatedButton
          gate="admin"
          variant="default" className="rounded-full"
          size="sm"
          onClick={() => setEditing({ rule: null, creating: true })}
          data-testid="baseline-new-rule"
        >
          <HugeiconsIcon icon={PlusIcon} strokeWidth={2} className="size-4" /> {t('newRule')}
        </GatedButton>
      </div>

      {error && <BlockError message={error} className="mb-4" />}

      {loading ? (
        <BlockLoading />
      ) : (
        <Frame dense spacing="sm" className="overflow-hidden">
          {/* 表格自己画内边距，panel 再来一层就是双层内边距 —— p-0 + shadow-none。 */}
          <FramePanel className="p-0 shadow-none">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-medium">{t('colRuleId')}</th>
                    <th scope="col" className="px-3 py-2 font-medium">{t('colTitle')}</th>
                    <th scope="col" className="px-3 py-2 font-medium">{t('colCategory')}</th>
                    <th scope="col" className="px-3 py-2 font-medium">{t('colPlatform')}</th>
                    <th scope="col" className="px-3 py-2 font-medium">{t('colSeverity')}</th>
                    <th scope="col" className="px-3 py-2 font-medium">{t('colJudgeOp')}</th>
                    <th scope="col" className="px-3 py-2 font-medium">{t('colEnabled')}</th>
                    <th scope="col" className="px-3 py-2 font-medium">{t('colSource')}</th>
                    <th scope="col" className="px-3 py-2 font-medium text-right">{t('colActions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((rule) => (
                    <tr key={rule.rule_id} className="border-b border-border hover:bg-muted/50">
                      <td className="px-3 py-2 font-mono text-xs">{rule.rule_id}</td>
                      <td className="px-3 py-2">{rule.title}</td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">{rule.category}</td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">{rule.platform || '—'}</td>
                      <td className="px-3 py-2 text-xs">{severityLabel(rule.severity)}</td>
                      <td className="px-3 py-2 text-xs" title={rule.judge.operator}>{operatorLabel(rule.judge.operator)}</td>
                      <td className="px-3 py-2">
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-xs font-medium',
                            rule.enabled === false
                              ? 'bg-secondary text-muted-foreground'
                              : 'bg-success/12 text-success',
                          )}
                        >
                          {rule.enabled === false ? t('ruleDisabled') : t('ruleEnabled')}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-xs text-muted-foreground">
                        {rule.source === 'custom' ? t('srcCustom') : t('srcBuiltin')}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center justify-end gap-1">
                          <GatedButton
                            gate="admin"
                            variant="ghost"
                            size="sm"
                            onClick={() => setEditing({ rule, creating: false })}
                          >
                            <HugeiconsIcon icon={PencilIcon} strokeWidth={2} className="size-3.5" /> {c('edit')}
                          </GatedButton>
                          <GatedButton
                            gate="admin"
                            variant="ghost"
                            size="sm"
                            onClick={() => setConfirmDelete(rule.rule_id)}
                          >
                            <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} className="size-3.5" /> {c('delete')}
                          </GatedButton>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {rules.length === 0 && (
                    <tr>
                      <td colSpan={9} className="px-3 py-10 text-center text-sm text-muted-foreground">
                        {t('rulesEmpty')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </FramePanel>
        </Frame>
      )}

      <AlertDialog open={confirmDelete !== null} onOpenChange={(v) => !v && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('deleteRuleTitle', { id: confirmDelete ?? '' })}</AlertDialogTitle>
            <AlertDialogDescription>{t('deleteRuleBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{c('cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const id = confirmDelete
                setConfirmDelete(null)
                if (id) void handleDelete(id)
              }}
            >
              {c('delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {editing && (
        <RuleEditorDialog
          creating={editing.creating}
          initial={editing.rule}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            void load()
          }}
        />
      )}
    </div>
  )
}

type Draft = {
  rule_id: string
  title: string
  category: string
  platform: string
  severity: (typeof SEVERITIES)[number]
  operator: Operator
  field: string
  expected: string
  on_missing: (typeof ON_MISSING)[number]
  query: string
  remediation_template: string
  standard_refs: string
  enabled: boolean
}

function draftFromRule(rule: BaselineRuleDoc | null): Draft {
  return {
    rule_id: rule?.rule_id ?? '',
    title: rule?.title ?? '',
    category: rule?.category ?? '',
    platform: rule?.platform ?? '',
    severity: rule?.severity ?? 'medium',
    operator: (rule?.judge.operator as Operator) ?? 'expect_empty',
    field: rule?.judge.field ?? '',
    expected: rule?.judge.expected ?? '',
    on_missing: rule?.judge.on_missing ?? 'error',
    query: rule?.collect?.query ?? '',
    remediation_template: rule?.remediation_template ?? '',
    standard_refs: (rule?.standard_refs ?? []).join(', '),
    enabled: rule?.enabled !== false,
  }
}

function RuleEditorDialog({
  creating,
  initial,
  onClose,
  onSaved,
}: {
  creating: boolean
  initial: BaselineRuleDoc | null
  onClose: () => void
  onSaved: () => void
}) {
  const t = useT(baselineCopy)
  const c = useT(commonCopy)
  const [draft, setDraft] = useState<Draft>(() => draftFromRule(initial))
  const [err, setErr] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const platformLabelId = useId()

  function patch(partial: Partial<Draft>) {
    setDraft((d) => ({ ...d, ...partial }))
  }

  const op = draft.operator
  const showField = operatorNeedsField(op)
  const showExpected = operatorNeedsExpected(op)
  const showQuery = operatorNeedsQuery(op)

  /** Lightweight client hint; the backend 400 remains authoritative. */
  function clientHint(): string | null {
    if (!draft.rule_id.trim()) return t('errRuleIdRequired')
    if (!draft.title.trim()) return t('errTitleRequired')
    if (showField && !draft.field.trim()) return t('errNeedsField', { op: operatorLabel(op) })
    if (showExpected && !draft.expected.trim()) return t('errNeedsExpected', { op: operatorLabel(op) })
    if (showQuery && !draft.query.trim()) return t('errNeedsQuery', { op: operatorLabel(op) })
    return null
  }

  async function handleSave() {
    setErr(null)
    const hint = clientHint()
    if (hint) {
      setErr(hint)
      return
    }
    const refs = draft.standard_refs
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const rule: BaselineRuleDoc = {
      rule_id: draft.rule_id.trim(),
      title: draft.title.trim(),
      category: draft.category.trim(),
      platform: draft.platform.trim(),
      severity: draft.severity,
      judge: {
        operator: op,
        ...(showField ? { field: draft.field.trim() } : {}),
        ...(showExpected ? { expected: draft.expected.trim() } : {}),
        on_missing: draft.on_missing,
      },
      ...(showQuery ? { collect: { query: draft.query } } : {}),
      standard_refs: refs,
      remediation_template: draft.remediation_template,
      enabled: draft.enabled,
    }
    setSaving(true)
    try {
      await api.baselineUpsertRule(rule)
      onSaved()
    } catch (e) {
      setErr((e as ApiError).message || t('errSave'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open onOpenChange={formDialogOpenChange((v) => { if (!v) onClose() })}>
      <DialogContent className="flex flex-col gap-0 overflow-hidden p-0 sm:max-w-[720px] max-h-[86vh]">
        {/* 原来是 `<DialogHeader title=... />` —— 这个 DialogHeader 不认 title 这个
            prop，于是弹窗根本没有标题（也没有可访问名），第一行直接是「规则 ID」
            那个字段标签。 */}
        <DialogHeader className="border-b px-6 pt-5 pb-4">
          <DialogTitle>{creating ? t('dlgCreateRule') : t('dlgEditRule')}</DialogTitle>
        </DialogHeader>
        {/* 默认只摆判定一条规则必需的字段；类别、平台、缺失时判定、整改模板、
            标准引用收进「高级」。编辑已有规则时这些字段有值，也只是收着，不会丢。 */}
        <div className="flex-1 min-h-0 space-y-4 overflow-auto px-6 py-5">
          <Field label={t('fieldRuleId')} hint={t('fieldRuleIdHint')}>
            {(id) => (
              <Input
                id={id}
                value={draft.rule_id}
                onChange={(e) => patch({ rule_id: e.target.value })}
                placeholder="linux.ssh.root_login"
                className="font-mono text-12"
                disabled={!creating}
              />
            )}
          </Field>

          <Field label={t('fieldTitle')}>
            {(id) => (
              <Input id={id} value={draft.title} onChange={(e) => patch({ title: e.target.value })} placeholder={t('titlePlaceholder')} />
            )}
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label={t('colSeverity')}>
              {(id) => (
                <Select
                  id={id}
                  value={draft.severity}
                  onChange={(v) => patch({ severity: v as Draft['severity'] })}
                  options={SEVERITIES}
                  render={severityLabel}
                />
              )}
            </Field>
            <Field label={t('fieldJudgeOp')}>
              {(id) => (
                <Select id={id} value={draft.operator} onChange={(v) => patch({ operator: v as Operator })} options={OPERATORS} render={operatorLabel} />
              )}
            </Field>
          </div>

          {(showField || showExpected) && (
            <div className="grid grid-cols-2 gap-3">
              {showField && (
                <Field label={t('fieldJudgeField')}>
                  {(id) => (
                    <Input id={id} value={draft.field} onChange={(e) => patch({ field: e.target.value })} placeholder="value" className="font-mono text-12" />
                  )}
                </Field>
              )}
              {showExpected && (
                <Field label={t('fieldExpectedInput')}>
                  {(id) => (
                    <Input id={id} value={draft.expected} onChange={(e) => patch({ expected: e.target.value })} placeholder="no" className="font-mono text-12" />
                  )}
                </Field>
              )}
            </div>
          )}

          {showQuery && (
            <Field label={t('fieldCollectQuery')}>
              {(id) => (
                <Textarea
                  id={id}
                  value={draft.query}
                  onChange={(e) => patch({ query: e.target.value })}
                  spellCheck={false}
                  className="min-h-[110px] font-mono text-12"
                  placeholder="SELECT value FROM ..."
                />
              )}
            </Field>
          )}

          <div className="flex items-center gap-2 text-sm text-foreground">
            <Checkbox id="rule-enabled" checked={draft.enabled} onCheckedChange={(v) => patch({ enabled: v })} />
            <Label htmlFor="rule-enabled">{t('enableThisRule')}</Label>
          </div>

          <Collapsible>
            <CollapsibleTrigger
              render={<Button type="button" variant="ghost" size="sm" data-testid="rule-editor-advanced" />}
              className="group -ms-2 text-muted-foreground"
            >
              <HugeiconsIcon
                icon={ChevronDownIcon}
                strokeWidth={2}
                aria-hidden="true"
                className="size-4 transition-transform group-data-[panel-open]:rotate-180"
              />
              {t('advanced')}
            </CollapsibleTrigger>
            <CollapsibleContent className="space-y-4 pt-3">
              <div className="space-y-1.5">
                <Label id={platformLabelId}>{t('fieldPlatform')}</Label>
                {/* 原来是自由文本框，标签里写着「linux / windows / 留空=通用」。三档
                    做成分段；已有规则用了别的值（rhel、ubuntu）就多一段，原值不丢。 */}
                <ButtonGroup aria-labelledby={platformLabelId}>
                  {platformOptions(draft.platform).map((p) => (
                    <Button
                      key={p || 'any'}
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-pressed={draft.platform.trim() === p}
                      onClick={() => patch({ platform: p })}
                      className="aria-pressed:bg-muted aria-pressed:font-semibold aria-pressed:text-foreground"
                    >
                      {platformLabel(p, t('platformAny'))}
                    </Button>
                  ))}
                </ButtonGroup>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Field label={t('colCategory')}>
                  {(id) => (
                    <Input id={id} value={draft.category} onChange={(e) => patch({ category: e.target.value })} placeholder="access-control" />
                  )}
                </Field>
                <Field label={t('fieldOnMissing')}>
                  {(id) => (
                    <Select id={id} value={draft.on_missing} onChange={(v) => patch({ on_missing: v as Draft['on_missing'] })} options={ON_MISSING} render={onMissingLabel} />
                  )}
                </Field>
              </div>

              <Field label={t('fieldRemediationTpl')}>
                {(id) => (
                  <Textarea
                    id={id}
                    value={draft.remediation_template}
                    onChange={(e) => patch({ remediation_template: e.target.value })}
                    className="min-h-[70px]"
                    placeholder={t('remediationPlaceholder')}
                  />
                )}
              </Field>

              <Field label={t('fieldStandardRefsInput')}>
                {(id) => (
                  <Input
                    id={id}
                    value={draft.standard_refs}
                    onChange={(e) => patch({ standard_refs: e.target.value })}
                    placeholder={t('standardRefsPlaceholder')}
                    className="font-mono text-12"
                  />
                )}
              </Field>
            </CollapsibleContent>
          </Collapsible>

          {err && (
            <div role="alert" className="flex items-start gap-2 rounded-md bg-destructive/10 px-3 py-2">
              <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} className="mt-0.5 size-3.5 shrink-0 text-destructive" />
              <span className="text-xs text-destructive">{err}</span>
            </div>
          )}
        </div>
        <DialogFooter className="mx-0 mb-0 px-6 py-4">
          <Button variant="outline" onClick={onClose} disabled={saving}>
            {c('cancel')}
          </Button>
          <Button variant="default" className="rounded-full" onClick={handleSave} disabled={saving} data-testid="rule-editor-save">
            {saving ? `${c('saving')}…` : c('save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/* 原来是 `<label>` 里再套一个 `<Label>`（label 嵌 label，无效 HTML）。现在一个
   `<Label htmlFor>` 指向控件；格式说明不写进标签，进标签旁的问号。 */
function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: (id: string) => ReactNode
}) {
  const id = useId()
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5">
        <Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>
        {hint ? <HintTip text={hint} /> : null}
      </div>
      {children(id)}
    </div>
  )
}

const BASE_PLATFORMS = ['', 'linux', 'windows']

/** 通用 / Linux / Windows，外加已有规则里出现的其它值（rhel、ubuntu…）。 */
function platformOptions(current: string): string[] {
  const v = current.trim()
  return v && !BASE_PLATFORMS.includes(v) ? [...BASE_PLATFORMS, v] : BASE_PLATFORMS
}

function platformLabel(p: string, anyLabel: string): string {
  if (p === '') return anyLabel
  if (p === 'linux') return 'Linux'
  if (p === 'windows') return 'Windows'
  return p
}

export function Select({
  id,
  value,
  onChange,
  options,
  render = String,
}: {
  /** 给触发按钮，让 `<Label htmlFor>` 指得到它。 */
  id?: string
  value: string
  onChange: (v: string) => void
  options: readonly string[]
  /** 显示文案；值仍是原始 key（严重度传 severityLabel）。 */
  render?: (v: string) => string
}) {
  /* 这三个下拉原来是原生 <select>：字号、圆角、箭头都和全站其它下拉不是一套，
     深色模式下还会露出系统配色。换成和检测规则页同一个 Select 原语。 */
  return (
    <UiSelect value={value} onValueChange={(v) => onChange(String(v ?? value))}>
      <UiSelectTrigger id={id} className="w-full">
        <UiSelectValue>{(v) => render(String(v))}</UiSelectValue>
      </UiSelectTrigger>
      <UiSelectContent>
        {options.map((o) => (
          <UiSelectItem key={o} value={o}>{render(o)}</UiSelectItem>
        ))}
      </UiSelectContent>
    </UiSelect>
  )
}

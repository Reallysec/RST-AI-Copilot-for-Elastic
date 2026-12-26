// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { useEffect, useState } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import {
  AlertCircleIcon, Cancel01Icon, CheckIcon, CheckmarkCircle02Icon, ChevronDownIcon, Copy01Icon, Loading03Icon,
  PlugSocketIcon,
} from '@hugeicons/core-free-icons'
import { toast } from 'sonner'

import { GatedButton } from '@/components/gated-button'
import { useIsAdmin } from '@/hooks/useGate'
import {
  api, type ApiError, type FeishuAppConfig, type FeishuAppInput, type FeishuAppTestResult,
} from '@/lib/api'
import { SettingField } from '@/components/shared/setting-field'
import { Alert, AlertDescription } from '@/components/reui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { FieldGroup, FieldSeparator } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { Switch } from '@/components/ui/switch'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { cn } from '@/lib/utils'
import { useT } from '@/lib/i18n'
import { commonCopy } from '@/locales/common'
import { notifyCopy } from '@/locales/notify'
import { ROLE_KEY, shellCopy } from '@/locales/shell'
import { apiErrorMessage } from '@/locales/errors'

/*
 * 飞书自建应用 —— 一份凭据管三件事：扫码登录（企业版）、应用身份发私信 / 进群、
 * 告警卡片上「已处置 / 误报 / 升级」按钮的回调。
 *
 * 和群机器人 webhook（投递目标里的「飞书」渠道）是两回事：webhook 只能往一个群
 * 里推，不知道是谁点的按钮；应用能私信到人，回调带操作人的 open_id，才能按本产品
 * 账号的角色判「这个人能不能改处置」。
 *
 * 密钥三件（App Secret / Verification Token / Encrypt Key）只写不读，留空 = 沿用
 * 已存的 —— 与 SMTP 密码、目标签名密钥同一套。改 App ID 不重填 Secret 后端会拒
 * （secret_reentry_required）：旧 Secret 是另一个应用的，留着只会换 token 失败。
 *
 * 两个回调地址是只读的：它们得和飞书开放平台后台登记的一字不差，所以在这里给出
 * 原文让人复制，而不是让人照着文档拼。
 */

type Draft = {
  app_id: string
  app_secret: string
  clear_app_secret: boolean
  domain: 'feishu' | 'lark'
  login_enabled: boolean
  default_role: 'viewer' | 'analyst'
  allowed_tenants: string
  verification_token: string
  clear_verification_token: boolean
  encrypt_key: string
  clear_encrypt_key: boolean
}

function toDraft(c: FeishuAppConfig): Draft {
  return {
    app_id: c.app_id,
    app_secret: '',
    clear_app_secret: false,
    domain: c.domain || 'feishu',
    login_enabled: c.login_enabled,
    default_role: c.default_role || 'viewer',
    allowed_tenants: (c.allowed_tenants ?? []).join(', '),
    verification_token: '',
    clear_verification_token: false,
    encrypt_key: '',
    clear_encrypt_key: false,
  }
}

export function FeishuAppBlock() {
  const t = useT(notifyCopy)
  const isAdmin = useIsAdmin()
  // GET /api/feishu/app 要管理员；非管理员进来不发请求，直接说一句。
  if (!isAdmin) return <p className="py-3 text-13 text-muted-foreground">{t('faAdminOnly')}</p>
  return <FeishuAppForm />
}

function FeishuAppForm() {
  const t = useT(notifyCopy)
  const c = useT(commonCopy)
  const sh = useT(shellCopy)
  const [config, setConfig] = useState<FeishuAppConfig | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [loadErr, setLoadErr] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [test, setTest] = useState<FeishuAppTestResult | null>(null)

  useEffect(() => {
    let alive = true
    api.feishuApp()
      .then((r) => {
        if (!alive) return
        setConfig(r)
        setDraft(toDraft(r))
      })
      .catch((e: ApiError) => { if (alive) setLoadErr(apiErrorMessage(e.body, e.message) || t('errLoadConfig')) })
    return () => { alive = false }
  }, [t])

  if (loadErr) {
    return (
      <Alert variant="destructive">
        <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} className="size-4" />
        <AlertDescription>{loadErr}</AlertDescription>
      </Alert>
    )
  }
  if (!config || !draft) {
    return <p className="py-6 text-center text-sm text-muted-foreground">{c('loading')}…</p>
  }

  function patch(p: Partial<Draft>) {
    setDraft((d) => (d ? { ...d, ...p } : d))
  }

  async function save() {
    if (!draft) return
    setErr(null)
    setSaving(true)
    try {
      const body: FeishuAppInput = {
        app_id: draft.app_id.trim(),
        domain: draft.domain,
        login_enabled: draft.login_enabled,
        default_role: draft.default_role,
        allowed_tenants: draft.allowed_tenants.split(/[,;\s]+/).filter(Boolean),
        ...(draft.clear_app_secret ? { clear_app_secret: true } : draft.app_secret.trim() ? { app_secret: draft.app_secret.trim() } : {}),
        ...(draft.clear_verification_token
          ? { clear_verification_token: true }
          : draft.verification_token.trim() ? { verification_token: draft.verification_token.trim() } : {}),
        ...(draft.clear_encrypt_key
          ? { clear_encrypt_key: true }
          : draft.encrypt_key.trim() ? { encrypt_key: draft.encrypt_key.trim() } : {}),
      }
      const r = await api.feishuAppSave(body)
      setConfig(r)
      setDraft(toDraft(r))
      setTest(null)
      toast.success(t('faSaved'))
    } catch (e) {
      const ex = e as ApiError
      setErr(apiErrorMessage(ex.body, ex.message) || t('errSave'))
    } finally {
      setSaving(false)
    }
  }

  async function runTest() {
    setTesting(true)
    setTest(null)
    try {
      setTest(await api.feishuAppTest())
    } catch (e) {
      const ex = e as ApiError
      setTest({ ok: false, error: apiErrorMessage(ex.body, ex.message) || t('errTest') })
    } finally {
      setTesting(false)
    }
  }

  // 未保存的改动不参与测试 —— 测试读的是网关里存着的那份。
  const dirty = JSON.stringify(draft) !== JSON.stringify(toDraft(config))

  return (
    <div className="flex flex-col gap-2.5">
      {config.sso_enabled && <Warn text={t('faWarnSso')} />}
      {!config.multi_user && <Warn text={t('faWarnNoUserDb')} />}
      {!config.public_base_url_set && <Warn text={t('faWarnBaseUrl')} />}
      {config.app_secret_stale && <Warn text={t('faWarnSecretStale')} destructive />}
      {err && <Warn text={err} destructive />}

      <FieldGroup className="gap-0">
        <SettingField title="App ID" labelFor="fa-app-id">
          <Input
            id="fa-app-id"
            value={draft.app_id}
            onChange={(e) => patch({ app_id: e.target.value })}
            placeholder="cli_a1b2c3d4e5f6"
            className="font-mono text-xs"
            autoComplete="off"
          />
        </SettingField>

        <SecretField
          id="fa-app-secret"
          title="App Secret"
          value={draft.app_secret}
          set={config.app_secret_set}
          stale={config.app_secret_stale}
          clear={draft.clear_app_secret}
          onChange={(v) => patch({ app_secret: v })}
          onClear={(v) => patch({ clear_app_secret: v, app_secret: '' })}
        />

        <SettingField title={t('faDomain')} hint={t('faDomainHint')}>
          <ToggleGroup
            multiple={false}
            value={[draft.domain]}
            onValueChange={(v) => patch({ domain: (v[0] as Draft['domain']) ?? 'feishu' })}
            variant="outline"
            size="sm"
            aria-label={t('faDomain')}
          >
            <ToggleGroupItem value="feishu">{t('faDomainFeishu')}</ToggleGroupItem>
            <ToggleGroupItem value="lark">Lark</ToggleGroupItem>
          </ToggleGroup>
        </SettingField>

        {/* 扫码登录挂在企业版（sso_oidc）下：没授权时开关灰着并说明，而不是让人
            打开、保存、再吃一个 403。 */}
        <SettingField
          title={t('faLogin')}
          description={config.login_entitled ? undefined : t('faLoginNeedsEnterprise')}
          hint={t('faLoginHint')}
          labelFor="fa-login"
          badge={config.login_entitled ? undefined : { label: t('faEnterprise'), variant: 'info-light' }}
          contentClassName="@md/field-group:w-auto"
        >
          <div className="flex @md/field-group:justify-end">
            <Switch
              id="fa-login"
              checked={draft.login_enabled}
              disabled={!config.login_entitled && !draft.login_enabled}
              onCheckedChange={(v) => patch({ login_enabled: v })}
            />
          </div>
        </SettingField>

        {/* 自动建号角色只在开了扫码登录时才有意义。 */}
        {draft.login_enabled && (
          <SettingField title={t('faDefaultRole')} hint={t('faDefaultRoleHint')}>
            <ToggleGroup
              multiple={false}
              value={[draft.default_role]}
              onValueChange={(v) => patch({ default_role: (v[0] as Draft['default_role']) ?? 'viewer' })}
              variant="outline"
              size="sm"
              aria-label={t('faDefaultRole')}
            >
              {(['viewer', 'analyst'] as const).map((r) => (
                <ToggleGroupItem key={r} value={r}>{sh(ROLE_KEY[r])}</ToggleGroupItem>
              ))}
            </ToggleGroup>
          </SettingField>
        )}

        {/* 租户、回调密钥、两个回调地址和开放平台清单都是一次性接入时才看的，收进「高级」。 */}
        <Collapsible>
          <div className="px-4 py-2">
            <CollapsibleTrigger
              render={<Button type="button" variant="ghost" size="sm" data-testid="feishu-advanced" />}
              className="group -ms-2 text-muted-foreground"
            >
              <HugeiconsIcon
                icon={ChevronDownIcon}
                strokeWidth={2}
                aria-hidden="true"
                className="size-4 transition-transform group-data-[panel-open]:rotate-180"
              />
              {t('faAdvanced')}
            </CollapsibleTrigger>
          </div>
          <CollapsibleContent>
            <FieldSeparator />
            <SettingField title={t('faTenants')} hint={t('faTenantsDesc')} labelFor="fa-tenants">
              <Input
                id="fa-tenants"
                value={draft.allowed_tenants}
                onChange={(e) => patch({ allowed_tenants: e.target.value })}
                placeholder="tenant_key, …"
                className="font-mono text-xs"
                autoComplete="off"
              />
            </SettingField>

            <SecretField
              id="fa-verify-token"
              title="Verification Token"
              hint={t('faTokenHint')}
              value={draft.verification_token}
              set={config.verification_token_set}
              clear={draft.clear_verification_token}
              onChange={(v) => patch({ verification_token: v })}
              onClear={(v) => patch({ clear_verification_token: v, verification_token: '' })}
            />

            <SecretField
              id="fa-encrypt-key"
              title="Encrypt Key"
              hint={t('faEncryptHint')}
              value={draft.encrypt_key}
              set={config.encrypt_key_set}
              clear={draft.clear_encrypt_key}
              onChange={(v) => patch({ encrypt_key: v })}
              onClear={(v) => patch({ clear_encrypt_key: v, encrypt_key: '' })}
            />

            <CopyField id="fa-redirect" title={t('faRedirectUri')} description={t('faRedirectUriDesc')} value={config.login_redirect_uri} />
            <CopyField id="fa-callback" title={t('faCallbackUrl')} description={t('faCallbackUrlDesc')} value={config.card_callback_url} last />

            {/* 开放平台那边要开的东西。只列真用得到的 —— 多申请的权限只会让企业管理员
                审批时多问一句「你要通讯录干什么」。 */}
            <div className="mx-4 mb-4 flex flex-col gap-1.5 rounded-md border border-dashed px-4 py-3">
              <p className="text-xs font-medium text-foreground">{t('faChecklistTitle')}</p>
              <ul className="flex list-disc flex-col gap-1 ps-4 text-xs text-pretty text-muted-foreground">
                <li>{t('faCheckBot')}</li>
                <li>{t('faCheckWeb')}</li>
                <li>{t('faCheckSend')}</li>
                <li>{t('faCheckDocx')}</li>
                <li>{t('faCheckCallback')}</li>
                <li>{t('faCheckNotNeeded')}</li>
              </ul>
            </div>
          </CollapsibleContent>
        </Collapsible>
      </FieldGroup>

      {test && (
        <p
          role="status"
          className={cn(
            'inline-flex items-center gap-1.5 text-13',
            !test.ok ? 'text-destructive' : test.bot ? 'text-success' : 'text-warning',
          )}
        >
          <HugeiconsIcon icon={test.ok ? (test.bot ? CheckIcon : AlertCircleIcon) : Cancel01Icon} strokeWidth={2} className="size-3.5 shrink-0" />
          {!test.ok
            ? t('testFailed', { err: test.error })
            : test.bot
              ? t('faTestOk', { name: test.bot.name || test.bot.open_id })
              : t('faTestNoBot', { warning: test.warning ?? '' })}
        </p>
      )}

      <div className="flex flex-row flex-wrap justify-end gap-3">
        <GatedButton
          gate="admin"
          variant="outline"
          className="rounded-full"
          size="sm"
          onClick={() => void runTest()}
          disabled={testing || dirty || !config.app_id || !config.app_secret_set}
          title={dirty ? t('faTestSaveFirst') : undefined}
        >
          <HugeiconsIcon
            icon={testing ? Loading03Icon : PlugSocketIcon}
            strokeWidth={2}
            className={testing ? 'size-3.5 animate-spin' : 'size-3.5'}
          />
          {t('faTest')}
        </GatedButton>
        <GatedButton gate="admin" className="rounded-full" size="sm" data-testid="feishu-save" onClick={() => void save()} disabled={saving || !dirty}>
          <HugeiconsIcon
            icon={saving ? Loading03Icon : CheckmarkCircle02Icon}
            strokeWidth={2}
            className={saving ? 'size-3.5 animate-spin' : 'size-3.5'}
          />
          {saving ? c('saving') : c('save')}
        </GatedButton>
      </div>
    </div>
  )
}

function Warn({ text, destructive }: { text: string; destructive?: boolean }) {
  return (
    <Alert variant={destructive ? 'destructive' : 'warning'}>
      <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} className="size-4" />
      <AlertDescription>{text}</AlertDescription>
    </Alert>
  )
}

function SecretField({
  id, title, hint, value, set, stale, clear, onChange, onClear,
}: {
  id: string
  title: string
  hint?: string
  value: string
  set: boolean
  stale?: boolean
  clear: boolean
  onChange: (v: string) => void
  onClear: (v: boolean) => void
}) {
  const t = useT(notifyCopy)
  return (
    <SettingField
      title={title}
      hint={hint}
      description={stale ? t('faSecretStale') : set ? t('smtpPasswordSet') : t('faSecretUnset')}
      labelFor={id}
    >
      <div className="flex flex-col gap-2">
        <Input
          id={id}
          type="password"
          autoComplete="new-password"
          value={value}
          disabled={clear}
          onChange={(e) => onChange(e.target.value)}
          className="font-mono text-xs"
        />
        {set && (
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <Checkbox checked={clear} onCheckedChange={(v) => onClear(v)} />
            {t('faClearSecret')}
          </label>
        )}
      </div>
    </SettingField>
  )
}

function CopyField({
  id, title, description, value, last,
}: {
  id: string
  title: string
  description: string
  value: string
  last?: boolean
}) {
  const t = useT(notifyCopy)
  const [copied, setCopied] = useState(false)

  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // 非安全上下文（http 内网地址）没有剪贴板 API；输入框本身可选中复制。
    }
  }

  return (
    <SettingField title={title} description={description} labelFor={id} last={last}>
      <InputGroup>
        <InputGroupInput
          id={id}
          readOnly
          value={value}
          className="font-mono text-xs"
          onFocus={(e) => e.currentTarget.select()}
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton size="icon-xs" aria-label={t('faCopy')} title={t('faCopy')} onClick={() => void copy()}>
            <HugeiconsIcon icon={copied ? CheckIcon : Copy01Icon} strokeWidth={2} aria-hidden="true" />
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </SettingField>
  )
}

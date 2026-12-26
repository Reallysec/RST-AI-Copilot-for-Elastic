// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { HugeiconsIcon } from '@hugeicons/react'
import {
  AlertCircleIcon, Database02Icon, Loading03Icon, PlugSocketIcon,
} from '@hugeicons/core-free-icons'

import { GatedButton } from '@/components/gated-button'
import { SettingField } from '@/components/shared/setting-field'
import { Alert, AlertDescription } from '@/components/reui/alert'
import { Badge } from '@/components/reui/badge'
import { IconTile } from '@/components/reui/icon-tile'
import { Input } from '@/components/ui/input'
import {
  Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle,
} from '@/components/ui/item'
import { Switch } from '@/components/ui/switch'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useT } from '@/lib/i18n'
import { settingsCopy } from '@/locales/settings'
import type { EsAuth } from './es-auth'
import { verifyCertsOn, type EsKey, type EsSettings, type EsTestState } from './es-connection-state'

/*
 * ES 连接的表单本体 —— 设置页的卡和首次安装的弹窗共用这一份。
 *
 * 两个入口的外壳不同（一个是页面上的一张卡，一个是登录后弹出来的框），但字段、
 * 校验、探活状态机完全一样。抄两遍的下场是有一天只改一边。
 *
 * 键名用后端 /api/settings 的扁平写法（`es.url`…），这样两个调用方都能把 draft
 * 直接 POST 出去，中间不需要一层映射。
 */

/*
 * 状态行：左边一个图标砖 + 名称，中间一枚状态 Badge，右边一个动作按钮。
 * 只有一条连接，所以不套列表外壳。
 */
export function EsStatusRow({
  url,
  test,
  onTest,
  disabled,
}: {
  url: string
  test: EsTestState
  onTest: () => void
  disabled?: boolean
}) {
  const t = useT(settingsCopy)
  // 后端按 method 默认拒写，viewer 点了只会拿 403 —— 在按钮上就挡住，
  // 两个入口（设置页的卡、首装弹窗）共用这一行，各挡各的会漏一边。
  const status =
    test.phase === 'ok'
      ? { variant: 'success-light' as const, label: t('connOk') }
      : test.phase === 'failed'
        ? { variant: 'destructive-light' as const, label: t('connFail') }
        : test.phase === 'testing'
          ? { variant: 'secondary' as const, label: t('connTesting') }
          : { variant: 'warning-light' as const, label: t('connUnverified') }

  return (
    <Item className="items-center px-4 py-3">
      <ItemMedia className="translate-y-0! self-center!">
        <IconTile variant="soft" size="sm">
          <HugeiconsIcon icon={Database02Icon} strokeWidth={2} className="size-4" />
        </IconTile>
      </ItemMedia>
      <ItemContent className="min-w-0 gap-0">
        <ItemTitle className="w-full min-w-0 gap-2">
          <span className="truncate">
            {test.phase === 'ok' && test.cluster_name ? test.cluster_name : 'Elasticsearch'}
          </span>
          <Badge size="sm" variant={status.variant}>{status.label}</Badge>
        </ItemTitle>
        <ItemDescription className="line-clamp-1 font-mono text-xs">
          {url.trim() || t('noUrlYet')}
          {test.phase === 'ok' && test.version ? ` · v${test.version}` : ''}
        </ItemDescription>
      </ItemContent>
      <ItemActions className="ml-auto shrink-0 justify-end">
        <GatedButton
          gate="admin"
          variant="outline"
          size="sm"
          onClick={onTest}
          disabled={disabled || test.phase === 'testing'}
        >
          <HugeiconsIcon
            icon={test.phase === 'testing' ? Loading03Icon : PlugSocketIcon}
            strokeWidth={2}
            className={test.phase === 'testing' ? 'size-3.5 animate-spin' : 'size-3.5'}
          />
          {test.phase === 'testing' ? t('testing') : t('testConnection')}
        </GatedButton>
      </ItemActions>
    </Item>
  )
}

/** 地址 / 认证方式 / 账号密码或 API key（+ https 才出现的 TLS 两行）。 */
export function EsFields({
  draft,
  patch,
  auth,
  onAuthChange,
  loading,
}: {
  draft: EsSettings
  patch: (k: EsKey, v: string) => void
  auth: EsAuth
  onAuthChange: (a: EsAuth) => void
  loading?: boolean
}) {
  const t = useT(settingsCopy)
  const verify = verifyCertsOn(draft['es.verify_certs'])
  const isHttps = draft['es.url'].trim().toLowerCase().startsWith('https://')

  return (
    <>
      <SettingField title={t('fieldClusterUrl')} labelFor="es-url">
        <Input
          id="es-url"
          value={draft['es.url']}
          onChange={(e) => patch('es.url', e.target.value)}
          placeholder="http://localhost:9200"
          disabled={loading}
          className="font-mono text-xs"
        />
      </SettingField>

      <SettingField title={t('fieldAuth')} contentClassName="@md/field-group:w-auto">
        <div className="flex @md/field-group:justify-end">
          <ToggleGroup
            multiple={false}
            value={[auth]}
            onValueChange={(v) => v[0] && onAuthChange(v[0] as EsAuth)}
            variant="outline"
            size="sm"
            aria-label={t('fieldAuth')}
            disabled={loading}
          >
            <ToggleGroupItem value="basic">{t('authBasic')}</ToggleGroupItem>
            <ToggleGroupItem value="api_key">{t('authApiKey')}</ToggleGroupItem>
          </ToggleGroup>
        </div>
      </SettingField>

      {auth === 'api_key' ? (
        <SettingField
          title={t('fieldApiKey')}
          hint={t('apiKeyDesc')}
          labelFor="es-api-key"
          last={!isHttps}
        >
          <Input
            id="es-api-key"
            type="password"
            value={draft['es.api_key']}
            onChange={(e) => patch('es.api_key', e.target.value)}
            disabled={loading}
            autoComplete="new-password"
            className="font-mono text-xs"
          />
        </SettingField>
      ) : (
      <>
      <SettingField title={t('fieldUser')} labelFor="es-user">
        <Input
          id="es-user"
          value={draft['es.user']}
          onChange={(e) => patch('es.user', e.target.value)}
          /* 说明搬进占位符：这一行的说明是「不填会怎样」，写在输入框里读的人
             正好在看输入框，写在标签下面则是先读一遍再回到框上。 */
          placeholder={t('userPlaceholder')}
          disabled={loading}
          autoComplete="off"
        />
      </SettingField>

      <SettingField
        title={t('fieldPassword')}
        labelFor="es-password"
        last={!isHttps}
      >
        <Input
          id="es-password"
          type="password"
          value={draft['es.password']}
          onChange={(e) => patch('es.password', e.target.value)}
          disabled={loading}
          autoComplete="new-password"
        />
      </SettingField>
      </>
      )}

      {/* TLS 两行只在 https 地址下出现 —— http 集群上它们无处生效，摆在那里
          只会让人以为自己漏配了什么。 */}
      {isHttps && (
        <>
          <SettingField
            title={t('fieldVerifyCerts')}
            hint={t('verifyCertsDesc')}
            labelFor="es-verify"
            contentClassName="@md/field-group:w-auto"
          >
            <div className="flex @md/field-group:justify-end">
              <Switch
                id="es-verify"
                checked={verify}
                onCheckedChange={(v) => patch('es.verify_certs', v ? 'true' : 'false')}
                disabled={loading}
              />
            </div>
          </SettingField>

          <SettingField
            title={t('fieldCaPath')}
            hint={t('caPathDesc')}
            labelFor="es-ca"
            last
          >
            <Input
              id="es-ca"
              value={draft['es.ca_cert']}
              onChange={(e) => patch('es.ca_cert', e.target.value)}
              placeholder="/certs/ca.pem"
              disabled={loading}
              className="font-mono text-xs"
            />
          </SettingField>
        </>
      )}
    </>
  )
}

/** 探活结果的解释 —— 失败原因，或「连上了但读不到索引」这种权限半通状态。 */
export function EsTestNotice({ test }: { test: EsTestState }) {
  const t = useT(settingsCopy)
  if (test.phase === 'failed') {
    return (
      <Alert variant="destructive">
        <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} className="size-4" />
        <AlertDescription>{test.error}</AlertDescription>
      </Alert>
    )
  }
  /* 连得上但读不到索引，是权限问题不是网络问题 —— 这两种「半通」状态如果只显示
     一个绿勾，客户会在后面每一个空页面上重新排查一遍。 */
  if (test.phase === 'ok' && test.can_list_indices === false) {
    return (
      <Alert variant="warning">
        <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} className="size-4" />
        <AlertDescription>
          {t('noListPerm')}
        </AlertDescription>
      </Alert>
    )
  }
  return null
}

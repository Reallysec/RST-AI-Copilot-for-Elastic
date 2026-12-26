// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useLocation, useNavigate } from '@tanstack/react-router'
import { HugeiconsIcon } from '@hugeicons/react'
import {
  ArrowLeft01Icon, DatabaseLockedIcon,
  LanguagesIcon, Loading03Icon, LogInIcon, MoonStarIcon, QrCodeIcon, RefreshIcon,
  Sun03Icon, ViewIcon, ViewOffSlashIcon,
} from '@hugeicons/core-free-icons'

import { login, LoginError } from '@/lib/auth'
import { setLang, useLang, useT } from '@/lib/i18n'
import { loginCopy, type LoginKey } from '@/locales/login'
import { getThemeMode, resolvedTheme, setThemeMode } from '@/lib/theme'
import { LoginBackdrop } from '@/components/auth/login-backdrop'
import { Logo, ProductMark } from '@/components/Logo'
import { Alert, AlertDescription } from '@/components/reui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput,
} from '@/components/ui/input-group'
import { Separator } from '@/components/ui/separator'

/*
 * 登录页：左边是字标、表单、法律行，右边一块说明面板；窄屏只留登录。
 *
 * 右边只放产品标志和「数据不出你的 ES」这句部署事实：来这一页的人是来登录的，
 * 不是来看介绍的。飞书扫码只在网关说它能用（企业版、管理员开了、配了应用）时才
 * 出现。不提供自助注册，飞书首次扫码自动建号除外。
 *
 * 飞书二维码是飞书官方 QR SDK 画的（iframe）。扫码确认后 SDK 通过 postMessage 给
 * tmp_code，页面把它拼到授权地址后面跳过去 —— 之后和「打开授权页」那条路完全一样，
 * 都回到网关的 /api/auth/feishu/callback。SDK 只有国内飞书版；Lark 只给授权页按钮。
 *
 * 保留的自有件：中英切换、主题切换、找回密码与法律文本弹窗；错误仍然内联（这一屏
 * 在 AppShell 之外，Toaster 挂在 shell 里，到不了这里）。
 */

// Registered legal entity, one form per UI language. Not in the copy table: it is a name, not copy.
const COPYRIGHT_HOLDER = { zh: '安徽斯普朗克信息技术有限公司', en: 'Anhui Reallysec Information Technology Ltd.' } as const

const SOURCE_URL = 'https://github.com/reallysec/RST-AI-Copilot-for-Elastic'

const FEISHU_QR_SDK =
  'https://lf-package-cn.feishucdn.com/obj/feishu-static/lark/passport/qrcode/LarkSSOSDKWebQRCode-1.0.3.js'

const FEISHU_ERRORS = new Set([
  'state', 'exchange', 'tenant', 'create', 'disabled', 'disabled_account', 'throttled',
])

interface FeishuConfig { enabled: boolean; domain?: 'feishu' | 'lark' }

interface QRLoginHandle {
  matchOrigin: (origin: string) => boolean
  matchData: (data: unknown) => boolean
}

declare global {
  interface Window {
    QRLogin?: (opts: { id: string; goto: string; width: string; height: string; style?: string }) => QRLoginHandle
  }
}

let sdkPromise: Promise<void> | null = null
function loadQrSdk(): Promise<void> {
  if (window.QRLogin) return Promise.resolve()
  sdkPromise ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement('script')
    s.src = FEISHU_QR_SDK
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => {
      sdkPromise = null
      reject(new Error('feishu qr sdk'))
    }
    document.head.appendChild(s)
  })
  return sdkPromise
}

function ProductPanel({ t }: { t: (k: LoginKey) => string }) {
  return (
    <aside className="relative hidden overflow-hidden border-border/70 bg-muted/25 px-14 py-12 lg:flex lg:min-h-svh lg:border-l">
      <LoginBackdrop />
      <div className="relative z-10 mx-auto flex w-full max-w-md flex-col justify-center gap-6">
        <ProductMark size={44} />
        <p className="flex items-start gap-2 text-sm leading-6 text-muted-foreground">
          <HugeiconsIcon icon={DatabaseLockedIcon} strokeWidth={2} className="mt-1 size-4 shrink-0" aria-hidden="true" />
          {t('dataStays')}
        </p>
      </div>
    </aside>
  )
}

function FeishuQrPanel({ domain, t, onBack }: {
  domain: 'feishu' | 'lark'
  t: (k: LoginKey) => string
  onBack: () => void
}) {
  const containerId = `feishu-qr-${useId().replace(/:/g, '')}`
  const [authorizeUrl, setAuthorizeUrl] = useState<string | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [nonce, setNonce] = useState(0)
  const handleRef = useRef<QRLoginHandle | null>(null)

  useEffect(() => {
    let cancelled = false
    setState('loading')
    void (async () => {
      try {
        // 每次都重新拿：授权地址里的 state 和刚种下的一次性 cookie 是一对。
        const r = await fetch('/api/auth/feishu/start', { credentials: 'same-origin' })
        if (!r.ok) throw new Error(`start ${r.status}`)
        const { authorize_url: url } = (await r.json()) as { authorize_url: string }
        if (cancelled) return
        setAuthorizeUrl(url)
        if (domain !== 'feishu') {
          setState('failed')
          return
        }
        await loadQrSdk()
        if (cancelled || !window.QRLogin) return
        const box = document.getElementById(containerId)
        if (box) box.innerHTML = ''
        handleRef.current = window.QRLogin({
          id: containerId, goto: url, width: '240', height: '240', style: 'width:240px;height:240px;border:0',
        })
        setState('ready')
      } catch {
        if (!cancelled) setState('failed')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [containerId, domain, nonce])

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const h = handleRef.current
      if (!h || !authorizeUrl || !h.matchOrigin(event.origin) || !h.matchData(event.data)) return
      const tmp = (event.data as { tmp_code?: string }).tmp_code
      if (!tmp) return
      window.location.href = `${authorizeUrl}&tmp_code=${encodeURIComponent(tmp)}`
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [authorizeUrl])

  return (
    <div className="flex flex-col items-center gap-5 text-center">
      <div className="relative flex size-[15.5rem] items-center justify-center rounded-xl border bg-white p-1">
        <div id={containerId} className={state === 'ready' ? '' : 'hidden'} />
        {state === 'loading' && (
          <HugeiconsIcon icon={Loading03Icon} strokeWidth={2} className="size-6 animate-spin text-muted-foreground" />
        )}
        {state === 'failed' && (
          <HugeiconsIcon icon={QrCodeIcon} strokeWidth={1.5} className="size-16 text-muted-foreground/60" />
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-medium">{t('feishuQrTitle')}</p>
        <p className="text-sm leading-6 text-pretty text-muted-foreground">
          {state === 'failed' && domain === 'feishu' ? t('feishuLoadFailed') : t('feishuQrHint')}
        </p>
      </div>
      <div className="flex w-full flex-col gap-2">
        {authorizeUrl && (
          <Button
            type="button"
            variant={state === 'failed' ? 'default' : 'link'}
            className={state === 'failed' ? 'w-full' : 'h-auto p-0 text-xs font-normal text-muted-foreground hover:text-foreground'}
            onClick={() => {
              window.location.href = authorizeUrl
            }}
          >
            {t('feishuOpenPage')}
          </Button>
        )}
        <div className="flex items-center justify-center gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onBack}>
            <HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} className="size-4" />
            {t('backToPassword')}
          </Button>
          {domain === 'feishu' && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setNonce((n) => n + 1)}>
              <HugeiconsIcon icon={RefreshIcon} strokeWidth={2} className="size-4" />
              {t('feishuRefresh')}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}

export default function LoginPage() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [feishu, setFeishu] = useState<FeishuConfig>({ enabled: false })
  const [mode, setMode] = useState<'password' | 'feishu'>('password')
  const lang = useLang()
  const [resetOpen, setResetOpen] = useState(false)
  const [dark, setDark] = useState(() => resolvedTheme() === 'dark')
  const navigate = useNavigate()
  const location = useLocation()
  const t = useT(loginCopy)

  // 网关把飞书回调的失败带回 ?feishu_error=<code>。读一次、翻译、从地址栏抹掉，
  // 免得刷新页面时同一句错误又冒出来。
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const code = params.get('feishu_error')
    if (!code) return
    setError(t(FEISHU_ERRORS.has(code) ? (`feishuErr_${code}` as LoginKey) : 'feishuErr_generic'))
    params.delete('feishu_error')
    const qs = params.toString()
    window.history.replaceState(null, '', window.location.pathname + (qs ? `?${qs}` : ''))
  }, [t])

  useEffect(() => {
    let cancelled = false
    fetch('/api/auth/feishu/config', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : { enabled: false }))
      .then((c: FeishuConfig) => {
        if (!cancelled) setFeishu(c)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [])

  const toggleTheme = () => {
    const next = resolvedTheme(getThemeMode()) === 'dark' ? 'light' : 'dark'
    setThemeMode(next)
    setDark(next === 'dark')
  }

  const backToPassword = useCallback(() => setMode('password'), [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!username || !password) {
      setError(t('validation'))
      return
    }
    setIsLoading(true)
    setError(null)
    try {
      await login(username, password)
      // Back to whatever the guard interrupted. `from` can only be set by an
      // in-app redirect, but validate it anyway: a value like `//evil.com` is a
      // protocol-relative URL the browser resolves off-site.
      const from = (location.state as { from?: string } | undefined)?.from
      const target = from && from.startsWith('/') && !from.startsWith('//') ? from : '/'
      /* `to` 是运行时拼出来的路径，给不了 TanStack 要的字面量类型；
         合法性上一行已经验过了。 */
      void navigate({ to: target as never, replace: true })
    } catch (err) {
      // The gateway distinguishes wrong-password from rate-limited; showing
      // its message is the difference between "try again" and "wait 5 minutes".
      setError((err instanceof LoginError && err.message) || t('failed'))
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="min-h-svh w-full bg-background lg:grid lg:grid-cols-[minmax(0,1fr)_620px]">
      <section className="flex min-h-svh min-w-0 flex-col px-4 py-5 sm:px-8 sm:py-6 lg:px-12">
        <header className="flex items-center justify-between gap-4">
          {/* The component, not public/wordmark.svg — the "RST" letters in it are
              filled with var(--t-fg), so they survive the dark theme. */}
          <Logo height={26} />
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('language')}
              className="text-muted-foreground hover:text-foreground"
              onClick={() => setLang(lang === 'zh' ? 'en' : 'zh')}
            >
              <HugeiconsIcon icon={LanguagesIcon} strokeWidth={2} className="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={dark ? t('themeToLight') : t('themeToDark')}
              className="text-muted-foreground hover:text-foreground"
              onClick={toggleTheme}
            >
              <HugeiconsIcon icon={dark ? Sun03Icon : MoonStarIcon} strokeWidth={2} className="size-4" />
            </Button>
          </div>
        </header>

        <main className="flex flex-1 flex-col justify-center py-10">
          <div className="mx-auto flex w-full max-w-[22.5rem] flex-col gap-7">
            {/* 同 PageHeader 的标题刻度（text-xl）：登录页不该比里面任何一页的标题都大。 */}
            <h1 className="text-center text-xl font-semibold tracking-tight text-balance">{t('title')}</h1>

            {error && (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {mode === 'feishu' && feishu.enabled ? (
              <FeishuQrPanel domain={feishu.domain ?? 'feishu'} t={t} onBack={backToPassword} />
            ) : (
              <>
                <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
                  <FieldGroup className="gap-3.5">
                    <Field className="gap-2">
                      <FieldLabel htmlFor="username">{t('username')}</FieldLabel>
                      {/* `required` so an empty submit is caught by the browser as
                          well as by the check in handleSubmit. */}
                      <Input
                        id="username"
                        type="text"
                        required
                        autoComplete="username"
                        placeholder="admin"
                        className="bg-background"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                      />
                    </Field>

                    <Field className="gap-2">
                      <div className="flex items-center justify-between gap-3">
                        <FieldLabel htmlFor="password">{t('password')}</FieldLabel>
                        <Button
                          type="button"
                          variant="link"
                          className="h-auto p-0 text-xs font-normal text-muted-foreground hover:text-foreground"
                          onClick={() => setResetOpen(true)}
                        >
                          {t('forgot')}
                        </Button>
                      </div>
                      <InputGroup className="w-full bg-background">
                        <InputGroupInput
                          id="password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          autoComplete="current-password"
                          placeholder="••••••••"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                        />
                        <InputGroupAddon align="inline-end">
                          <InputGroupButton
                            type="button"
                            size="icon-xs"
                            className="text-muted-foreground hover:text-foreground"
                            aria-label={showPassword ? t('hidePassword') : t('showPassword')}
                            aria-pressed={showPassword}
                            onClick={() => setShowPassword((v) => !v)}
                          >
                            <HugeiconsIcon
                              icon={showPassword ? ViewOffSlashIcon : ViewIcon}
                              strokeWidth={2}
                              aria-hidden="true"
                              className="size-4"
                            />
                          </InputGroupButton>
                        </InputGroupAddon>
                      </InputGroup>
                    </Field>
                  </FieldGroup>

                  <Button type="submit" className="w-full" disabled={isLoading}>
                    <HugeiconsIcon
                      icon={isLoading ? Loading03Icon : LogInIcon}
                      strokeWidth={2}
                      className={isLoading ? 'size-4 animate-spin' : 'size-4'}
                    />
                    {t('submit')}
                  </Button>
                </form>

                {feishu.enabled && (
                  <>
                    <div className="flex items-center gap-3">
                      <Separator className="flex-1" />
                      <span className="text-xs text-muted-foreground">{t('orContinue')}</span>
                      <Separator className="flex-1" />
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full"
                      onClick={() => {
                        setError(null)
                        setMode('feishu')
                      }}
                    >
                      <HugeiconsIcon icon={QrCodeIcon} strokeWidth={2} className="size-4" />
                      {t('feishuButton')}
                    </Button>
                  </>
                )}
              </>
            )}
          </div>
        </main>

        {/* 法律行：开源许可证和源码地址 + 法人实体版权行。AGPL 第 13 条要求
            经网络使用的人能拿到源码，所以放在登录之前就看得到的地方；改过代码再部署的，
            把 SOURCE_URL 换成自己的仓库。 */}
        <footer className="flex flex-col items-center gap-2 text-center text-xs leading-6 text-muted-foreground">
          <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:text-foreground hover:underline">
            {t('sourceLink')}
          </a>
          <span>Copyright © {new Date().getFullYear()} {COPYRIGHT_HOLDER[lang]}</span>
        </footer>
      </section>

      <ProductPanel t={t} />

      <Dialog open={resetOpen} onOpenChange={setResetOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('resetTitle')}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-3 px-6 pb-6 text-sm leading-relaxed text-muted-foreground">
            {(['resetBody2', 'resetBody3', 'resetBody4'] as const).map((k) => (
              <p key={k}>{t(k)}</p>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

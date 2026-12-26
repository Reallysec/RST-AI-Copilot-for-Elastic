// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
/*
 * 登录页的文案。
 *
 * 这一屏在 AppShell 之外（还没登录，拿不到 per-user prefs），语言按
 * `lib/i18n` 的回落走 —— 在这里切成英文，进去之后整站都是英文。
 *
 * 原先这张表内联在 LoginPage 里，早于 `lib/i18n` 存在；形状本来就是一个
 * Bundle，只是没走 useT。搬过来之后全站文案只有 locales/ 一个去处。
 */
import type { Bundle } from '@/lib/i18n'

export type LoginKey =
  | 'language'
  | 'themeToLight'
  | 'themeToDark'
  | 'showPassword'
  | 'hidePassword'
  | 'title'
  | 'username'
  | 'password'
  | 'submit'
  | 'validation'
  | 'failed'
  | 'forgot'
  | 'resetTitle'
  | 'resetBody2'
  | 'resetBody3'
  | 'resetBody4'
  | 'close'
  | 'sourceLink'
  | 'dataStays'
  | 'orContinue'
  | 'feishuButton'
  | 'feishuQrTitle'
  | 'feishuQrHint'
  | 'feishuOpenPage'
  | 'feishuRefresh'
  | 'backToPassword'
  | 'feishuLoadFailed'
  | 'feishuErr_state'
  | 'feishuErr_exchange'
  | 'feishuErr_tenant'
  | 'feishuErr_create'
  | 'feishuErr_disabled'
  | 'feishuErr_disabled_account'
  | 'feishuErr_throttled'
  | 'feishuErr_generic'

export const loginCopy: Bundle<LoginKey> = {
  zh: {

    language: '切换到英文',
    themeToLight: '切换到浅色',
    themeToDark: '切换到深色',
    showPassword: '显示密码',
    hidePassword: '隐藏密码',
    title: '登录 RST AI Copilot for Elastic',
    username: '账号',
    password: '密码',
    submit: '登录',
    validation: '请填写账号和密码。',
    failed: '登录失败，请重试。',
    forgot: '忘记密码？',
    resetTitle: '找回密码',
    resetBody2: '① 多账号部署：请管理员在「系统设置 → 用户」里给你重置密码。',
    resetBody3: '② 单账号部署（只有 admin）：请联系运维人员，在网关主机上修改登录密码的环境变量并重启网关。',
    resetBody4: '登录之后可以在账号菜单里自己改密码。',
    close: '知道了',
    sourceLink: '开源软件（AGPL-3.0）· 获取源码',
    dataStays: '部署在你自己的服务器上。查询结果只发给你配置的大模型，并可先脱敏。',
    orContinue: '或',
    feishuButton: '飞书扫码登录',
    feishuQrTitle: '用飞书扫码登录',
    feishuQrHint: '打开飞书 App 扫一扫，在手机上确认即可登录。首次登录会自动创建账号。',
    feishuOpenPage: '二维码加载不出来？打开飞书授权页',
    feishuRefresh: '刷新二维码',
    backToPassword: '使用账号密码登录',
    feishuLoadFailed: '飞书二维码加载失败。请确认这台电脑能访问飞书，或改用授权页登录。',
    feishuErr_state: '登录请求已过期，或不是从本页发起的，请重新扫码。',
    feishuErr_exchange: '飞书登录失败（核验身份出错）。请重试，或请管理员检查飞书应用配置。',
    feishuErr_tenant: '你所在的飞书企业不在允许登录的范围内。',
    feishuErr_create: '创建账号失败，请联系管理员。',
    feishuErr_disabled: '飞书扫码登录未启用。',
    feishuErr_disabled_account: '你的账号已被停用，请联系管理员。',
    feishuErr_throttled: '尝试次数过多，请几分钟后再试。',
    feishuErr_generic: '飞书登录失败，请重试。',
  },
  en: {

    language: 'Switch to Chinese',
    themeToLight: 'Switch to light theme',
    themeToDark: 'Switch to dark theme',
    showPassword: 'Show password',
    hidePassword: 'Hide password',
    title: 'Sign in to RST AI Copilot for Elastic',
    username: 'Account',
    password: 'Password',
    submit: 'Sign in',
    validation: 'Enter both account and password.',
    failed: 'Sign-in failed, try again.',
    forgot: 'Forgot password?',
    resetTitle: 'Password reset',
    resetBody2: '① Multi-account deployment: ask an administrator to reset it under Settings → Users.',
    resetBody3: '② Single-account deployment (admin only): ask your ops team to change the login password environment variable on the gateway host and restart the gateway.',
    resetBody4: 'Once signed in you can change your own password from the account menu.',
    close: 'Got it',
    sourceLink: 'Open source (AGPL-3.0) · Get the source code',
    dataStays: 'Runs on your own servers. Query results go only to the LLM you configure, and can be masked first.',
    orContinue: 'or',
    feishuButton: 'Sign in with Feishu',
    feishuQrTitle: 'Scan with Feishu',
    feishuQrHint: 'Scan with the Feishu app and confirm on your phone. An account is created the first time you sign in.',
    feishuOpenPage: 'QR code not loading? Open the Feishu authorization page',
    feishuRefresh: 'Refresh QR code',
    backToPassword: 'Use account and password',
    feishuLoadFailed: 'Could not load the Feishu QR code. Check that this computer can reach Feishu, or use the authorization page.',
    feishuErr_state: 'The sign-in request expired or did not start on this page. Scan again.',
    feishuErr_exchange: 'Feishu sign-in failed while verifying your identity. Retry, or ask an administrator to check the Feishu app settings.',
    feishuErr_tenant: 'Your Feishu organization is not allowed to sign in here.',
    feishuErr_create: 'Could not create your account. Contact an administrator.',
    feishuErr_disabled: 'Feishu sign-in is not enabled.',
    feishuErr_disabled_account: 'Your account is disabled. Contact an administrator.',
    feishuErr_throttled: 'Too many attempts. Try again in a few minutes.',
    feishuErr_generic: 'Feishu sign-in failed. Try again.',
  },
}

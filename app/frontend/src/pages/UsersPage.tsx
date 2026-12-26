// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { GRID_EDGE, GRID_LAYOUT } from '@/lib/gridPreset'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import {
  AlertCircleIcon, Delete02Icon, Key01Icon, Loading03Icon, MoreHorizontalCircle01Icon,
  Search01Icon, ToggleOffIcon, ToggleOnIcon, Unlink01Icon, UserAdd01Icon, UserGroupIcon,
} from '@hugeicons/core-free-icons'
import { toast } from 'sonner'
import { useTable, type ColumnDef, type SortingState } from '@tanstack/react-table'

import { api, type ApiError, type UserAccount, type UserRole, type UsersPayload } from '@/lib/api'
import { useMe } from '@/lib/auth'
import { useT, type Translate } from '@/lib/i18n'
import { commonCopy } from '@/locales/common'
import { ROLE_HINT_KEY, ROLE_KEY, shellCopy, type ShellKey } from '@/locales/shell'
import { usersCopy } from '@/locales/users'
import { Alert, AlertDescription } from '@/components/reui/alert'
import { Badge } from '@/components/reui/badge'
import { DataGrid, dataGridFeatures, type DataGridFeatures } from '@/components/reui/data-grid/data-grid'
import { DataGridColumnHeader } from '@/components/reui/data-grid/data-grid-column-header'
import { DataGridScrollArea } from '@/components/reui/data-grid/data-grid-scroll-area'
import { DataGridTable } from '@/components/reui/data-grid/data-grid-table'
import {
  Frame, FrameHeader, FramePanel, FrameTitle,
} from '@/components/reui/frame'
import { PageHeader } from '@/components/shell/page-header'
import { AdminOnlyView } from '@/components/gated-button'
import { useIsAdmin } from '@/hooks/useGate'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { HintTip } from '@/components/hint-tip'
import { draftFor, isSelfReset, roleEditable, type KeyedDraft } from './users-state'

/*
 * 用户与角色。
 *
 * 后端在 Phase 03 就把这四个接口做全了（GET / POST / PATCH / DELETE `/api/users`），
 * 界面一直没有入口 —— 管理员登录进来找不到「在哪加人」，不是权限不够，是页面没做。
 *
 * 三个后端已经在守的规矩，这里同样拦一道（拦是礼貌，不是控制 —— 每一条后端都会
 * 再拒一次）：不能停用自己、不能删自己、密码至少 8 位。
 *
 * `multi_user=false` 表示没配独立用户表（没有 Postgres），这时整个部署只有 .env
 * 里那一个 admin，加人是加不进去的 —— 与其让人填完表单吃一个 400，不如把话说在
 * 前面。
 *
 * 版式：Frame 卡头 + 工具条（搜索）+ DataGrid + 行尾「…」菜单。不做多选 / 批量
 * 改角色（三五个账号用不上），也没有成员详情（账号只有名字和角色，没有第二层）。
 */

const MIN_PASSWORD = 8

/* 角色名和角色说明走 shell.ts —— 账号菜单和个人资料抽屉读的是同一份。这里原来
   自己又抄了一遍，是全站第三份。 */
function roleName(t: Translate<ShellKey>, role: string): string {
  return ROLE_KEY[role] ? t(ROLE_KEY[role]) : role
}
function roleHint(t: Translate<ShellKey>, role: string): string | undefined {
  return ROLE_HINT_KEY[role] ? t(ROLE_HINT_KEY[role]) : undefined
}

/*
 * GET /api/users 要管理员。这一页原本就"整页就是管理员页"，只是非管理员进来
 * 看到的是加载失败，而不是一句"你看不到"。
 */
export function UsersPage() {
  const t = useT(usersCopy)
  const isAdmin = useIsAdmin()
  if (!isAdmin) return <AdminOnlyView title={t('title')} />
  return <UsersView />
}

function UsersView() {
  const t = useT(usersCopy)
  const c = useT(commonCopy)
  const sh = useT(shellCopy)
  const me = useMe()
  // 用户管理是管理员的事，后端也这么判。me 还没回来时不抢先禁用（按 !== false），
  // 免得页面一闪一个全灰的表。
  const canManage = me?.is_admin !== false
  const [data, setData] = useState<UsersPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [resetFor, setResetFor] = useState<string | null>(null)
  const [deleteFor, setDeleteFor] = useState<string | null>(null)
  const [unbindFor, setUnbindFor] = useState<string | null>(null)
  const [disableFor, setDisableFor] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [sorting, setSorting] = useState<SortingState>([{ id: 'username', desc: false }])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setData(await api.usersList())
    } catch (e) {
      setError((e as ApiError).message || t('errLoad'))
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load
    load()
  }, [load])

  /* 四个接口回的都是全量快照，所以每次写完直接换掉整份，不用再拉一次。 */
  const run = useCallback(async (key: string, op: () => Promise<UsersPayload>, ok: string) => {
    setBusy(key)
    try {
      setData(await op())
      toast.success(ok)
    } catch (e) {
      toast.error((e as ApiError).message || t('errAction'))
    } finally {
      setBusy(null)
    }
  }, [t])

  const myName = me?.user?.username ?? ''
  const users = data?.users ?? []
  const roles = data?.roles ?? (['admin', 'analyst', 'viewer'] as UserRole[])
  const singleUser = data != null && !data.multi_user

  /* 客户端搜索：账号总共就几个到几十个，全量在手里，不值得为它开一个后端参数。 */
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return users
    return users.filter((u) => u.username.toLowerCase().includes(q) || roleName(sh, u.role).toLowerCase().includes(q))
  }, [users, query, sh])

  const columns = useMemo<ColumnDef<DataGridFeatures, UserAccount>[]>(() => [
    {
      accessorKey: 'username',
      id: 'username',
      header: ({ column }) => <DataGridColumnHeader title={t('colAccount')} column={column} />,
      cell: ({ row }) => (
        <span className="inline-flex items-center gap-2 font-medium">
          {row.original.username}
          {row.original.username === myName && (
            <Badge variant="secondary" size="sm">{t('currentSession')}</Badge>
          )}
          {row.original.feishu_open_id && (
            <Badge variant="info-light" size="sm">
              {row.original.feishu_name
                ? t('feishuBound', { name: row.original.feishu_name })
                : t('feishuBoundNoName')}
            </Badge>
          )}
        </span>
      ),
      enableSorting: true,
      minSize: 200,
      meta: { headerTitle: t('colAccount'), autoSize: true },
    },
    {
      accessorKey: 'role',
      id: 'role',
      header: ({ column }) => <DataGridColumnHeader title={t('colRole')} column={column} />,
      cell: ({ row }) => {
        const u = row.original
        // 自己那一行不给改角色：降级自己之后连改回来的入口都没有（后端同样拒）。
        const editable = roleEditable(u.username, myName)
        return (
          <Select
            value={u.role}
            onValueChange={(v) => run(u.username, () => api.userUpdate(u.username, { role: v as UserRole }), t('okRole'))}
            disabled={busy === u.username || !canManage || !editable}
          >
            <SelectTrigger
              size="sm"
              className="w-[150px]"
              aria-label={t('roleOf', { name: u.username })}
              title={editable ? undefined : t('roleSelfLocked')}
            >
              <SelectValue>{roleName(sh, u.role)}</SelectValue>
            </SelectTrigger>
            {/* 弹层默认和触发器同宽（150px），第二行的角色说明被截成「可以改配置、管…」。
                说明才是选角色时真正要读的东西：弹层放宽，说明允许换行。 */}
            <SelectContent align="start" className="w-auto min-w-72 max-w-96">
              {roles.map((r) => (
                <SelectItem key={r} value={r}>
                  <span className="flex flex-col gap-0.5">
                    <span>{roleName(sh, r)}</span>
                    <span className="text-xs whitespace-normal text-muted-foreground">{roleHint(sh, r)}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )
      },
      size: 180,
      enableSorting: true,
      meta: { headerTitle: t('colRole') },
    },
    {
      accessorKey: 'disabled',
      id: 'status',
      header: ({ column }) => <DataGridColumnHeader title={t('colStatus')} column={column} />,
      cell: ({ row }) => row.original.disabled
        ? <Badge variant="destructive-light">{t('statusDisabled')}</Badge>
        : <Badge variant="success-light">{t('statusOk')}</Badge>,
      size: 110,
      enableSorting: true,
      meta: { headerTitle: t('colStatus') },
    },
    {
      id: 'actions',
      header: () => <span className="sr-only">{t('colActions')}</span>,
      cell: ({ row }) => {
        const u = row.original
        const isMe = u.username === myName
        const rowBusy = busy === u.username
        return (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-7"
                  aria-label={t('actionsOf', { name: u.username })}
                  disabled={rowBusy || !canManage}
                />
              }
            >
              <HugeiconsIcon
                icon={rowBusy ? Loading03Icon : MoreHorizontalCircle01Icon}
                strokeWidth={2}
                className={rowBusy ? 'size-4 animate-spin' : 'size-4'}
                aria-hidden="true"
              />
            </DropdownMenuTrigger>
            <DropdownMenuContent side="bottom" align="end" className="w-44">
              <DropdownMenuGroup>
                <DropdownMenuItem onClick={() => setResetFor(u.username)}>
                  <HugeiconsIcon icon={Key01Icon} strokeWidth={2} className="size-4" aria-hidden="true" />
                  {t('resetPassword')}
                </DropdownMenuItem>
                {/* 停用自己会把自己锁在门外，删自己更是；后端两条都会拒，这里先不给点。 */}
                <DropdownMenuItem
                  disabled={isMe}
                  onClick={() => u.disabled
                    ? void run(u.username, () => api.userUpdate(u.username, { disabled: false }), t('okEnabled'))
                    : setDisableFor(u.username)}
                >
                  <HugeiconsIcon icon={u.disabled ? ToggleOnIcon : ToggleOffIcon} strokeWidth={2} className="size-4" aria-hidden="true" />
                  {u.disabled ? t('enable') : t('disable')}
                </DropdownMenuItem>
                {u.feishu_open_id && (
                  <DropdownMenuItem onClick={() => setUnbindFor(u.username)}>
                    <HugeiconsIcon icon={Unlink01Icon} strokeWidth={2} className="size-4" aria-hidden="true" />
                    {t('unbindFeishu')}
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" disabled={isMe} onClick={() => setDeleteFor(u.username)}>
                  <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} className="size-4" aria-hidden="true" />
                  {t('delete')}
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        )
      },
      size: 56,
      enableSorting: false,
      enableResizing: false,
      meta: { headerTitle: t('colActions') },
    },
  ], [t, sh, roles, busy, canManage, myName, run])

  const table = useTable({
    features: dataGridFeatures,
    columns,
    data: filtered,
    getRowId: (row) => row.username,
    state: { sorting },
    onSortingChange: setSorting,
  })

  return (
    <div className="@container flex w-full flex-col gap-5">
      <PageHeader
        title={t('title')}
        actions={
          <Button
            size="sm"
            disabled={singleUser || !canManage}
            onClick={() => setAddOpen(true)}
          >
            <HugeiconsIcon icon={UserAdd01Icon} strokeWidth={2} className="size-4" />
            {t('newUser')}
          </Button>
        }
      />

      {error && (
        <Alert variant="destructive">
          <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} className="size-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {singleUser && (
        <Alert>
          <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} className="size-4" />
          <AlertDescription>
            {t('singleUserNotice')}
          </AlertDescription>
        </Alert>
      )}

      <section aria-label={t('secList')}>
        <DataGrid
          table={table}
          recordCount={filtered.length}
          isLoading={loading && users.length === 0}
          loadingMode="skeleton"
          emptyMessage={users.length > 0 && filtered.length === 0 ? t('noMatch') : undefined}
          tableLayout={{ ...GRID_LAYOUT, headerSticky: true }}
          tableClassNames={{
            bodyRow: '[&>td]:h-12',
            edgeCell: GRID_EDGE,
          }}
        >
          <Frame dense spacing="sm" className="w-full min-w-0">
            <FrameHeader className="flex-row items-center justify-between gap-3">
              <FrameTitle className="flex items-center gap-1.5 text-balance">
                {t('cardTitle')}
                <HintTip text={t('cardDesc')} />
              </FrameTitle>
            </FrameHeader>
            <FramePanel className="p-0! shadow-none!">
              <div className="flex flex-wrap items-center justify-between gap-2 px-(--frame-panel-header-px) py-2.5">
                <InputGroup className="w-full max-w-xs">
                  <InputGroupAddon align="inline-start">
                    <HugeiconsIcon icon={Search01Icon} strokeWidth={2} className="size-4" aria-hidden="true" />
                  </InputGroupAddon>
                  <InputGroupInput
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t('searchPlaceholder')}
                    aria-label={t('searchPlaceholder')}
                  />
                </InputGroup>
                <span className="text-xs text-muted-foreground">{t('countLine', { n: users.length })}</span>
              </div>
              <Separator />
              {!loading && users.length === 0 ? (
                <Empty>
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <HugeiconsIcon icon={UserGroupIcon} strokeWidth={2} />
                    </EmptyMedia>
                    <EmptyTitle>{t('emptyTitle')}</EmptyTitle>
                    <EmptyDescription>{t('emptyDesc')}</EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : (
                <DataGridScrollArea>
                  <DataGridTable />
                </DataGridScrollArea>
              )}
            </FramePanel>
          </Frame>
        </DataGrid>
      </section>

      {/* 解绑之后这个飞书账号再扫码会另建一个新账号（自动建号规则），不会回到这里；
          已登录的会话不动 —— 要切断访问用「停用」。两件事都写进确认框，免得
          管理员以为解绑 = 踢人。 */}
      <AlertDialog open={unbindFor !== null} onOpenChange={(v) => !v && setUnbindFor(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('unbindTitle', { name: unbindFor ?? '' })}</AlertDialogTitle>
            <AlertDialogDescription>{t('unbindBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{c('cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const name = unbindFor
                setUnbindFor(null)
                // 解绑接口只回 {ok}，不是全量快照 —— 成功后再拉一次列表。
                if (name) {
                  void run(name, async () => {
                    await api.feishuUnbind(name)
                    return api.usersList()
                  }, t('okUnbound'))
                }
              }}
            >
              {t('unbindFeishu')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 停用会立刻撤掉这个账号的全部会话，对方正在用就会被踢出去，所以先确认。
          启用是放人进来、随时能撤回，不拦。 */}
      <AlertDialog open={disableFor !== null} onOpenChange={(v) => !v && setDisableFor(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('disableTitle', { name: disableFor ?? '' })}</AlertDialogTitle>
            <AlertDialogDescription>{t('disableBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{c('cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const name = disableFor
                setDisableFor(null)
                if (name) void run(name, () => api.userUpdate(name, { disabled: true }), t('okDisabled'))
              }}
            >
              {t('disable')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AddUserDialog
        open={addOpen}
        roles={roles}
        onOpenChange={setAddOpen}
        onCreate={async (body) => {
          setData(await api.userCreate(body))
          toast.success(t('okCreated'))
        }}
      />

      <ResetPasswordDialog
        username={resetFor}
        self={isSelfReset(resetFor, myName)}
        onOpenChange={(v) => !v && setResetFor(null)}
        onReset={async (password) => {
          if (!resetFor) return
          const self = isSelfReset(resetFor, myName)
          setData(await api.userUpdate(resetFor, { password }))
          if (self) {
            // 后端撤掉了这个账号的全部会话，当前这个也在内 —— 与其让下一次点击莫名
            // 跳去登录页，不如现在就说清楚并带过去。
            toast.success(t('okResetSelf'))
            window.location.assign('/v2/login')
            return
          }
          toast.success(t('okReset'))
        }}
      />

      {/* 删除不可逆，走一道 AlertDialog；原来是行尾一个图标按钮
          直接删。 */}
      <AlertDialog open={deleteFor !== null} onOpenChange={(v) => !v && setDeleteFor(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('deleteUser', { name: deleteFor ?? '' })}</AlertDialogTitle>
            <AlertDialogDescription>{t('deleteConfirmBody')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{c('cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                const name = deleteFor
                setDeleteFor(null)
                if (name) void run(name, () => api.userDelete(name), t('okDeleted'))
              }}
            >
              {t('delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

interface AddDraft {
  username: string
  password: string
  role: UserRole
  error: string | null
}
const BLANK_ADD: AddDraft = { username: '', password: '', role: 'viewer', error: null }

interface ResetDraft {
  password: string
  error: string | null
}
const BLANK_RESET: ResetDraft = { password: '', error: null }

function AddUserDialog({
  open, roles, onOpenChange, onCreate,
}: {
  open: boolean
  roles: UserRole[]
  onOpenChange: (v: boolean) => void
  onCreate: (body: { username: string; password: string; role: UserRole }) => Promise<void>
}) {
  const t = useT(usersCopy)
  const c = useT(commonCopy)
  const sh = useT(shellCopy)
  // 草稿绑在「这一次打开」上：取消掉的输入下次打开不能还在（UI 审计 M-21）。
  const [draft, setDraft] = useState<KeyedDraft<AddDraft>>({ key: null, value: BLANK_ADD })
  const synced = draftFor(draft, open ? 'open' : null, BLANK_ADD)
  if (synced !== draft) setDraft(synced)
  const { username, password, role, error } = synced.value
  const edit = (p: Partial<AddDraft>) => setDraft((d) => ({ ...d, value: { ...d.value, ...p } }))
  const setUsername = (v: string) => edit({ username: v })
  const setPassword = (v: string) => edit({ password: v })
  const setRole = (v: UserRole) => edit({ role: v })
  const setError = (v: string | null) => edit({ error: v })
  const [saving, setSaving] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!username.trim()) return setError(t('errUsernameRequired'))
    if (password.length < MIN_PASSWORD) return setError(t('errPasswordShort', { n: MIN_PASSWORD }))
    setSaving(true)
    setError(null)
    try {
      await onCreate({ username: username.trim(), password, role })
      onOpenChange(false)
    } catch (err) {
      setError((err as ApiError).message || t('errCreate'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('dlgAddTitle')}</DialogTitle>
        </DialogHeader>
        <form className="flex flex-col gap-5 px-6 pb-6" onSubmit={submit}>
          <FieldGroup className="gap-4">
            <Field className="gap-2">
              <FieldLabel htmlFor="new-username">{t('fieldAccount')}</FieldLabel>
              <Input
                id="new-username"
                autoComplete="off"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </Field>
            <Field className="gap-2">
              <FieldLabel htmlFor="new-password">{t('fieldInitialPassword')}</FieldLabel>
              {/* 明文框而不是 password 框：这是管理员替别人设的初始密码，要能核对着
                  念给对方；对方登录后自己改。 */}
              <Input
                id="new-password"
                autoComplete="off"
                placeholder={t('minChars', { n: MIN_PASSWORD })}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
            <Field className="gap-2">
              <FieldLabel htmlFor="new-role">{t('fieldRole')}</FieldLabel>
              <Select value={role} onValueChange={(v) => setRole(v as UserRole)}>
                <SelectTrigger id="new-role" className="w-full">
                  <SelectValue>{roleName(sh, role)}</SelectValue>
                </SelectTrigger>
                <SelectContent align="start" className="w-auto min-w-72 max-w-96">
                  {roles.map((r) => (
                    <SelectItem key={r} value={r}>
                      <span className="flex flex-col gap-0.5">
                        <span>{roleName(sh, r)}</span>
                        <span className="text-xs whitespace-normal text-muted-foreground">{roleHint(sh, r)}</span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </FieldGroup>

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {c('cancel')}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && (
                <HugeiconsIcon icon={Loading03Icon} strokeWidth={2} className="size-4 animate-spin" />
              )}
              {t('create')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function ResetPasswordDialog({
  username, self, onOpenChange, onReset,
}: {
  username: string | null
  /** 在给自己重置：当前会话也会被撤掉，要先说清楚（UI 审计 L-35）。 */
  self: boolean
  onOpenChange: (v: boolean) => void
  onReset: (password: string) => Promise<void>
}) {
  const t = useT(usersCopy)
  const c = useT(commonCopy)
  // 弹窗常驻不卸载：草稿要跟着「给谁重置」换，不然给 A 填的明文密码会预填在给 B
  // 的弹窗里，直接点「重置」就设给了 B（UI 审计 H-10）。
  const [draft, setDraft] = useState<KeyedDraft<ResetDraft>>({ key: null, value: BLANK_RESET })
  const synced = draftFor(draft, username, BLANK_RESET)
  if (synced !== draft) setDraft(synced)
  const { password, error } = synced.value
  const setPassword = (v: string) => setDraft((d) => ({ ...d, value: { ...d.value, password: v } }))
  const setError = (v: string | null) => setDraft((d) => ({ ...d, value: { ...d.value, error: v } }))
  const [saving, setSaving] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (password.length < MIN_PASSWORD) return setError(t('errPasswordShort', { n: MIN_PASSWORD }))
    setSaving(true)
    setError(null)
    try {
      await onReset(password)
      onOpenChange(false)
    } catch (err) {
      setError((err as ApiError).message || t('errReset'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={username !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('dlgResetTitle', { name: username ?? '' })}</DialogTitle>
        </DialogHeader>
        <form className="flex flex-col gap-5 px-6 pb-6" onSubmit={submit}>
          <Field className="gap-2">
            <FieldLabel htmlFor="reset-password">{t('fieldNewPassword')}</FieldLabel>
            <Input
              id="reset-password"
              autoComplete="off"
              placeholder={t('minChars', { n: MIN_PASSWORD })}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <p className="text-xs text-muted-foreground">
            {t('resetNotice')}
          </p>
          {self && (
            <Alert variant="warning">
              <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} className="size-4" />
              <AlertDescription>{t('resetSelfWarning')}</AlertDescription>
            </Alert>
          )}

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {c('cancel')}
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && (
                <HugeiconsIcon icon={Loading03Icon} strokeWidth={2} className="size-4 animate-spin" />
              )}
              {t('reset')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default UsersPage

// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { useCallback, useEffect, useState } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import {
  AlertCircleIcon, ArrowTurnBackwardIcon, CheckmarkCircle02Icon, Download01Icon, Loading03Icon,
  MoreVerticalIcon, RefreshIcon, RocketIcon,
} from '@hugeicons/core-free-icons'
import { toast } from 'sonner'

import { GatedButton } from '@/components/gated-button'
import { useGate } from '@/hooks/useGate'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { api, type ReleaseOverview, type ReleaseUpdaterJob, type ReleaseUpdaterStatus } from '@/lib/api'
import { cn } from '@/lib/utils'
import { BlockLoading } from '@/components/shared/block-states'
import { SettingField } from '@/components/shared/setting-field'
import { Alert, AlertDescription } from '@/components/reui/alert'
import { Badge } from '@/components/reui/badge'
import {
  Timeline, TimelineContent, TimelineHeader, TimelineIndicator, TimelineItem, TimelineSeparator,
  TimelineTitle,
} from '@/components/reui/timeline'
import { BeforeUpgrade, ReleaseNotes } from '@/components/settings/release-notes'
import { SettingsCard } from '@/components/settings/settings-card'
import { UpdateHistoryCard } from '@/components/settings/update-history-card'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { useT } from '@/lib/i18n'
import { releaseCopy } from '@/locales/release'
import { settingsCopy, type SettingsKey } from '@/locales/settings'

/* ---------------- 在线更新 ---------------- */

/*
 * Online update. The container downloads + verifies + stages a newer release;
 * installing it (docker load / compose / health gate / rollback) is the host's
 * deploy/rst-update.sh, because a container can't run docker.
 *
 * 1.2.25+: when the host runs rst-update.sh as a systemd service (--serve), the
 * Install button hands it the request and this card follows the job step by step
 * (the design is RST AI Fabric's one-click updater). Without that service the
 * card keeps the old flow — staged, then "run this on the host" — and shows the
 * one-time command that turns one-click on.
 *
 * Backend (admin): GET /api/admin/release/status · POST …/check · …/download ·
 * …/install · …/rollback
 */

const STEPS = ['verify', 'load', 'backup', 'switch', 'health'] as const
const STEP_KEY: Record<(typeof STEPS)[number], SettingsKey> = {
  verify: 'updStepVerify',
  load: 'updStepLoad',
  backup: 'updStepBackup',
  switch: 'updStepSwitch',
  health: 'updStepHealth',
}
const SERVICE_CMD = 'sudo ./deploy/rst-update.sh --install-service'
const MANUAL_CMD = 'sudo ./deploy/rst-update.sh'

type Status = Awaited<ReturnType<typeof api.releaseStatus>>

export function OnlineUpdateCard() {
  const t = useT(settingsCopy)
  const r = useT(releaseCopy)
  const [notes, setNotes] = useState<ReleaseOverview | null>(null)
  // 取的是哪一次的说明：没取回之前不能说「没有取到」。
  const [notesFor, setNotesFor] = useState<string | null>(null)
  const [status, setStatus] = useState<Status | null>(null)
  const [loading, setLoading] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [checking, setChecking] = useState(false)
  const [requesting, setRequesting] = useState(false)
  const [confirm, setConfirm] = useState<'install' | 'rollback' | null>(null)
  const [err, setErr] = useState<string | null>(null)
  // The gateway restarts in the middle of an install; polls fail until it is back.
  const [unreachable, setUnreachable] = useState(false)
  // A job we started from this page: follow it even before the daemon picks it up.
  const [following, setFollowing] = useState<string | null>(null)
  // The version this page was loaded with: after an install the tab still runs
  // the old frontend until it reloads.
  const [bootVersion, setBootVersion] = useState<string | null>(null)

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true)
    try {
      const st = await api.releaseStatus()
      setStatus(st)
      setUnreachable(false)
      setBootVersion((v) => v ?? st.running_version)
      if (!quiet) setErr(null)
    } catch (e) {
      if (quiet) setUnreachable(true)
      else setErr(e instanceof Error ? e.message : String(e))
    } finally {
      if (!quiet) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  // 说明和更新记录不跟着 2 秒一次的轮询走，只在会改变它们的东西变了时重取。
  const notesKey = [status?.running_version, status?.available?.version, status?.staged_version,
    status?.updater?.job?.job_id, status?.updater?.job?.state].join('|')
  const loaded = status !== null
  useEffect(() => {
    if (!loaded) return
    let alive = true
    // 取不到不挡更新：待更新的版本会写「没有取到更新说明」。
    const done = (n: ReleaseOverview | null) => {
      if (!alive) return
      setNotes(n)
      setNotesFor(notesKey)
    }
    api.releaseNotes().then(done, () => done(null))
    return () => { alive = false }
  }, [loaded, notesKey])

  const updater: ReleaseUpdaterStatus | undefined = status?.updater
  const job = updater?.job ?? null
  const busy = !!updater && (updater.pending || job?.state === 'running')
  const tracking = busy || (following !== null && job?.job_id !== following) || unreachable

  // Poll every 2 s while a job is queued / running or the gateway is restarting.
  useEffect(() => {
    if (!tracking) return
    const id = window.setInterval(() => void load(true), 2000)
    return () => window.clearInterval(id)
  }, [tracking, load])

  // Announce the outcome of a job started from this page, once.
  useEffect(() => {
    if (!job || job.job_id !== following || job.state === 'running') return
    setFollowing(null)
    if (job.state === 'succeeded') toast.success(t(job.action === 'rollback' ? 'updRolledBackOk' : 'updInstalledOk', { version: job.version_to }))
    else toast.error(t('updJobFailed'))
  }, [job, following, t])

  async function checkNow() {
    setChecking(true)
    setErr(null)
    try {
      const st = await api.releaseCheck()
      setStatus(st)
      if (!st.check_ok) toast.warning(t('updateUnchecked'))
      else if (st.available) toast.success(t('updateFound', { version: st.available.version }))
      else toast.success(t('updateLatest'))
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setChecking(false)
    }
  }

  async function download() {
    setDownloading(true)
    setErr(null)
    try {
      await api.releaseDownload()
      await load() // refresh running/staged/available from the source of truth
      toast.success(t('updateStaged'))
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setDownloading(false)
    }
  }

  async function submit(kind: 'install' | 'rollback') {
    setConfirm(null)
    setRequesting(true)
    setErr(null)
    try {
      const { job_id } = kind === 'install'
        ? await api.releaseInstall(status?.staged_version ?? '')
        : await api.releaseRollback()
      setFollowing(job_id)
      await load(true)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setRequesting(false)
    }
  }

  const available = status?.available ?? null
  const staged = status?.staged_version ?? null
  const running = status?.running_version ?? null
  // Backend only ever offers a version strictly newer than running, so "有 offer
  // 且尚未暂存该版本" = 可下载。已暂存该版本 = 就绪、按钮禁用。
  const canDownload = !!available && available.version !== staged
  // 「已暂存但还没装」不能写成「已是最新」—— 那会让人以为没事可做。
  const stagedReady = !!staged && staged !== running
  const unchecked = !loading && status != null && status.checked === false && !available && !staged
  const checkOff = status?.check_disabled === true
  const oneClick = !!updater?.available
  const canInstall = oneClick && stagedReady && !busy && !requesting
  // The page still runs the old frontend after a successful install.
  const needsReload = job?.state === 'succeeded' && !!running && bootVersion !== null && running !== bootVersion

  // 一个随阶段切换的主操作：升级中 → 下载 → 安装 → 否则只剩「立即检查」（outline）。
  const stage: 'busy' | 'download' | 'install' | 'check' = busy || requesting
    ? 'busy'
    : canDownload
      ? 'download'
      : canInstall
        ? 'install'
        : 'check'
  const adminGate = useGate('admin')
  const target = canDownload ? available.version : stagedReady ? staged : null
  const targetNotes = target && notes?.pending?.version_to === target ? notes.pending.notes : []
  const notesLoading = notesFor !== notesKey
  const showMore = stage !== 'check' || oneClick
  const spin = (on: boolean) => (on ? 'size-3.5 animate-spin' : 'size-3.5')

  return (
    <div className="flex flex-col gap-4">
    <SettingsCard
      title={t('updateCardTitle')}
      footer={
        err || job || unreachable ? (
          /* `FrameFooter` 自己就是 flex-col，这里不用再套一层间距容器。 */
          <>
            {err && (
              <Alert variant="destructive">
                <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} className="size-4" />
                <AlertDescription>{err}</AlertDescription>
              </Alert>
            )}
            {(job || unreachable) && (
              <JobProgress job={job} unreachable={unreachable} log={updater?.log ?? null}
                needsReload={needsReload} t={t} />
            )}
          </>
        ) : null
      }
    >
      <SettingField
        title={t('updateCurrentVersion')}
        hint={checkOff ? t('updateCheckOff') : unchecked ? t('updateUnchecked') : undefined}
        last={oneClick && !target}
      >
        <div className="flex flex-wrap items-center gap-2 @md/field-group:justify-end">
          <code className="font-mono text-sm">{loading ? '…' : running ?? '—'}</code>
          {!loading && (
            <Badge
              size="sm"
              variant={canDownload ? 'primary-light' : stagedReady ? 'success-light' : 'secondary'}
            >
              {canDownload
                ? t('updateFound', { version: available.version })
                : stagedReady
                  ? t('updateStagedPending', { version: staged })
                  : checkOff
                    ? t('updateCheckOffShort')
                    : unchecked
                      ? t('updateUncheckedShort')
                      : t('updateLatest')}
            </Badge>
          )}
          {stage === 'busy' ? (
            <Button className="rounded-full" size="sm" disabled data-testid="update-primary">
              <HugeiconsIcon icon={Loading03Icon} strokeWidth={2} className={spin(true)} />
              {t('updInstalling')}
            </Button>
          ) : stage === 'download' ? (
            <GatedButton
              gate="admin"
              className="rounded-full"
              size="sm"
              data-testid="update-primary"
              onClick={() => void download()}
              disabled={loading || checking || downloading}
            >
              <HugeiconsIcon icon={downloading ? Loading03Icon : Download01Icon} strokeWidth={2} className={spin(downloading)} />
              {downloading ? t('updateDownloading') : t('updateDownload')}
            </GatedButton>
          ) : stage === 'install' ? (
            <GatedButton
              gate="admin"
              className="rounded-full"
              size="sm"
              data-testid="update-primary"
              onClick={() => setConfirm('install')}
              disabled={loading}
            >
              <HugeiconsIcon icon={RocketIcon} strokeWidth={2} className="size-3.5" />
              {t('updInstall', { version: staged ?? '' })}
            </GatedButton>
          ) : (
            <GatedButton
              gate="admin"
              variant="outline"
              className="rounded-full"
              size="sm"
              data-testid="update-primary"
              onClick={() => void checkNow()}
              disabled={loading || checking || checkOff}
            >
              <HugeiconsIcon icon={checking ? Loading03Icon : RefreshIcon} strokeWidth={2} className={spin(checking)} />
              {checking ? t('updateChecking') : t('updateCheckNow')}
            </GatedButton>
          )}
          {showMore && (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    className="rounded-full"
                    aria-label={t('updMore')}
                    data-testid="update-more"
                    aria-disabled={!adminGate.allowed || undefined}
                    title={adminGate.reason || undefined}
                    onClick={(e) => { if (!adminGate.allowed) e.preventDefault() }}
                  >
                    <HugeiconsIcon icon={MoreVerticalIcon} strokeWidth={2} aria-hidden="true" />
                  </Button>
                }
              />
              {adminGate.allowed && (
                <DropdownMenuContent align="end" className="min-w-40">
                  <DropdownMenuGroup>
                    {stage !== 'check' && (
                      <DropdownMenuItem onClick={() => void checkNow()} disabled={loading || checking || downloading || checkOff}>
                        <HugeiconsIcon icon={RefreshIcon} strokeWidth={2} aria-hidden="true" />
                        {checking ? t('updateChecking') : t('updateCheckNow')}
                      </DropdownMenuItem>
                    )}
                    {oneClick && (
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() => setConfirm('rollback')}
                        disabled={loading || busy || requesting}
                      >
                        <HugeiconsIcon icon={ArrowTurnBackwardIcon} strokeWidth={2} aria-hidden="true" />
                        {t('updRollback')}
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              )}
            </DropdownMenu>
          )}
        </div>
      </SettingField>

      {target && !busy && (
        <section aria-label={r('whatsNew')} className={cn('flex flex-col gap-3 p-4', !oneClick && 'border-b')}>
          <h3 className="text-sm font-medium">{r('fromTo', { from: running ?? '—', to: target })}</h3>
          <div className="max-h-96 overflow-y-auto" tabIndex={0} role="region" aria-label={r('whatsNew')}>
            {notesLoading ? <BlockLoading className="py-6" /> : <ReleaseNotes notes={targetNotes} />}
          </div>
        </section>
      )}

      {!oneClick && (
        <SettingField title={t('updInstallTitle')} description={t('updNoServiceDesc')} last>
          <div className="flex flex-col gap-1.5 text-xs @md/field-group:items-end">
            <code className="rounded-md bg-muted px-2 py-1 font-mono">{SERVICE_CMD}</code>
            <span className="text-muted-foreground">
              {t('updManualHint')} <code className="font-mono">{MANUAL_CMD}</code>
            </span>
          </div>
        </SettingField>
      )}

      <AlertDialog open={confirm !== null} onOpenChange={(v) => !v && setConfirm(null)}>
        <AlertDialogContent className={confirm === 'install' ? 'data-[size=default]:sm:max-w-lg' : undefined}>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm === 'rollback' ? t('updRollbackTitle') : r('fromTo', { from: running ?? '—', to: staged ?? '' })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === 'rollback' ? t('updRollbackBody') : t('updInstallConfirmBody')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {confirm === 'install' && (
            notesLoading ? <BlockLoading className="py-6" /> : targetNotes.length > 0
              ? <BeforeUpgrade notes={targetNotes} className="max-h-[40dvh] overflow-y-auto" />
              : <p className="text-sm text-muted-foreground">{r('noNotes')}</p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>{t('updCancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant={confirm === 'rollback' ? 'destructive' : 'default'}
              // 「升级前请注意」还没显示出来，不能先确认。
              disabled={confirm === 'install' && notesLoading}
              onClick={() => confirm && void submit(confirm)}
            >
              {confirm === 'rollback' ? t('updRollback') : t('updInstallNow')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsCard>
    <UpdateHistoryCard data={notes} />
    </div>
  )
}

function JobProgress({ job, unreachable, log, needsReload, t }: {
  job: ReleaseUpdaterJob | null
  unreachable: boolean
  log: string | null
  needsReload: boolean
  t: (k: SettingsKey, p?: Record<string, string | number>) => string
}) {
  const stepIdx = job ? STEPS.indexOf(job.step as (typeof STEPS)[number]) : -1
  const done = job?.state === 'succeeded'
  // Timeline marks items <= value as completed.
  const value = done ? STEPS.length : Math.max(stepIdx, 0)
  const failed = job && ['failed', 'rolled_back', 'interrupted'].includes(job.state)
  const stateKey: Record<ReleaseUpdaterJob['state'], SettingsKey> = {
    running: 'updStateRunning',
    succeeded: 'updStateSucceeded',
    failed: 'updStateFailed',
    rolled_back: 'updStateRolledBack',
    interrupted: 'updStateInterrupted',
  }
  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-background p-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">
          {job?.action === 'rollback' ? t('updJobRollback') : t('updJobInstall')}
          {job?.version_to ? ` · ${job.version_from || '—'} → ${job.version_to}` : ''}
        </span>
        {job && (
          <Badge
            size="sm"
            variant={done ? 'success-light' : failed ? 'destructive-light' : 'primary-light'}
          >
            {t(stateKey[job.state])}
          </Badge>
        )}
        {unreachable && <Badge size="sm" variant="warning-light">{t('updRestarting')}</Badge>}
      </div>

      {job?.action !== 'rollback' && (
        <Timeline value={value} orientation="horizontal" className="ps-1">
          {STEPS.map((s, i) => {
            const current = job?.state === 'running' && i === stepIdx
            const broke = failed && i === stepIdx
            return (
              <TimelineItem key={s} step={i + 1} className="not-last:pe-4">
                <TimelineHeader>
                  <TimelineSeparator className="bg-border" />
                  <TimelineTitle className={cn('text-xs', broke && 'text-destructive')}>{t(STEP_KEY[s])}</TimelineTitle>
                  <TimelineIndicator
                    className={cn(
                      'flex size-4 items-center justify-center border-none',
                      i < value && 'bg-success/15 text-success',
                      current && 'bg-primary/15 text-primary',
                      broke && 'bg-destructive/15 text-destructive',
                      !(i < value) && !current && !broke && 'bg-muted',
                    )}
                  >
                    {i < value && <HugeiconsIcon icon={CheckmarkCircle02Icon} strokeWidth={2} className="size-3" />}
                    {current && <HugeiconsIcon icon={Loading03Icon} strokeWidth={2} className="size-3 animate-spin" />}
                    {broke && <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={2} className="size-3" />}
                  </TimelineIndicator>
                </TimelineHeader>
                <TimelineContent />
              </TimelineItem>
            )
          })}
        </Timeline>
      )}

      {job?.message && failed && <p className="text-xs text-destructive">{job.message}</p>}
      {job?.backup_file && <p className="text-xs text-muted-foreground">{t('updBackupFile', { file: job.backup_file })}</p>}
      {needsReload && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span>{t('updReloadHint')}</span>
          <Button size="sm" variant="outline" className="rounded-full" onClick={() => window.location.reload()}>
            {t('updReload')}
          </Button>
        </div>
      )}
      {log && (
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground">{t('updShowLog')}</summary>
          <pre className="mt-2 max-h-56 overflow-auto rounded-md bg-muted p-2 font-mono whitespace-pre-wrap">{log}</pre>
        </details>
      )}
    </div>
  )
}

// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { useState, type ReactNode } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { Cancel01Icon, ChevronDownIcon, Delete02Icon, Loading03Icon, SparklesIcon } from '@hugeicons/core-free-icons'

import { Badge } from '@/components/reui/badge'
import { Frame, FrameHeader, FramePanel, FrameTitle } from '@/components/reui/frame'
import { Button } from '@/components/ui/button'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useT } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { componentsCopy } from '@/locales/components'
import { ThreadMeta } from './thread-menu'
import type { StarterGroup, StarterQuestion, ThreadSummary } from './types'

const RECENT_LIMIT = 4
const ANGLE_ROW = 'flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm outline-none transition-colors hover:bg-accent/40 focus-visible:bg-accent/40'

/*
 * 还没提问时的首页。顺序是：提问框 → 现在有什么要处理（overview）→ 示例问题 →
 * 最近的会话。提问是主任务，放最前；概览压成一排跟在后面，仍在首屏里。
 */
export function StartView({ heading, overview, askBox, groups, threads, onAsk, onDraft, onOpenThread, onDeleteThread }: {
  heading: string
  overview: ReactNode
  askBox: ReactNode
  groups: StarterGroup[]
  threads: ThreadSummary[]
  onAsk: (question: string) => void
  onDraft: (text: string) => void
  onOpenThread: (id: string) => void
  onDeleteThread?: (id: string) => void
}) {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center gap-6 px-4 py-6">
      <div className="mx-auto w-full max-w-2xl space-y-5">
        <h2 className="text-center text-2xl font-semibold tracking-tight text-balance">{heading}</h2>
        {askBox}
        {overview}
      </div>
      <Starters groups={groups} onAsk={onAsk} onDraft={onDraft} />
      {threads.length > 0 && (
        <RecentThreads threads={threads.slice(0, RECENT_LIMIT)} onOpen={onOpenThread} onDelete={onDeleteThread} />
      )}
    </div>
  )
}

function Starters({ groups, onAsk, onDraft }: {
  groups: StarterGroup[]
  onAsk: (question: string) => void
  onDraft: (text: string) => void
}) {
  const t = useT(componentsCopy)
  const [groupId, setGroupId] = useState<string>()
  const [openText, setOpenText] = useState<string>()
  // AI 追加的角度按问题存在这里，不放进 Angles：卡片一收起它就卸载，花额度换来的角度会丢。
  const [extra, setExtra] = useState<Record<string, string[]>>({})
  const [thinkingText, setThinkingText] = useState<string>()
  const [problem, setProblem] = useState<{ text: string; message: string }>()
  const group = groups.find((g) => g.id === groupId) ?? groups[0]
  if (!group) return null
  const open = group.questions.find((q) => q.text === openText && q.angles)

  const suggest = async ({ text: key, angles = [], suggest: request }: StarterQuestion) => {
    // 同一时间只跑一个，切到别的卡片也不能再发。
    if (!request || thinkingText !== undefined) return
    setThinkingText(key)
    setProblem(undefined)
    let added = 0
    try {
      await request([...angles.map((a) => a.label), ...(extra[key] ?? [])], (angle) => {
        added += 1
        setExtra((all) => ({ ...all, [key]: [...(all[key] ?? []), angle] }))
      })
      if (added === 0) setProblem({ text: key, message: t('starterMoreAnglesNone') })
    } catch (e) {
      setProblem({ text: key, message: e instanceof Error ? e.message : String(e) })
    } finally {
      setThinkingText(undefined)
    }
  }

  return (
    <section aria-label={group.label} className="space-y-3">
      {/* 只有一组时不写组名：卡片本身已经说明点一下就问。 */}
      {groups.length > 1 && (
        <Tabs
          value={group.id}
          onValueChange={(v) => {
            setGroupId(String(v))
            setOpenText(undefined)
          }}
          className="items-center"
        >
          <TabsList>
            {groups.map((g) => (
              <TabsTrigger key={g.id} value={g.id}>{g.icon}{g.label}</TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      )}

      <ul className="grid gap-3 sm:grid-cols-3">
        {group.questions.map((q) => {
          const isOpen = q === open
          return (
            <li key={q.text}>
              <button
                type="button"
                aria-expanded={q.angles ? isOpen : undefined}
                onClick={() => (q.angles ? setOpenText(isOpen ? undefined : q.text) : onAsk(q.text))}
                className={cn(
                  'flex h-full w-full gap-2 rounded-lg border px-4 py-3 text-left outline-none transition-colors hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring',
                  isOpen && 'border-foreground/30 bg-accent/40',
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{q.label}</span>
                  {q.hint && <span className="mt-1 block text-xs text-muted-foreground">{q.hint}</span>}
                </span>
                {q.angles && (
                  <HugeiconsIcon
                    icon={ChevronDownIcon}
                    strokeWidth={2}
                    aria-hidden="true"
                    className={cn('mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform', isOpen && 'rotate-180')}
                  />
                )}
              </button>
            </li>
          )
        })}
      </ul>

      {open && (
        <Angles
          key={open.text}
          question={open}
          extra={extra[open.text] ?? []}
          thinking={thinkingText === open.text}
          locked={thinkingText !== undefined}
          problem={problem?.text === open.text ? problem.message : undefined}
          onSuggest={() => void suggest(open)}
          onAsk={onAsk}
          onClose={() => setOpenText(undefined)}
          onWriteOwn={() => {
            onDraft(open.label)
            setOpenText(undefined)
          }}
        />
      )}
      <span className="sr-only" role="status">{open ? t('starterOptionsTitle', { question: open.label }) : ''}</span>
    </section>
  )
}

/** 一个笼统的问题有好几种具体查法，列出来让人挑，不替人决定。 */
function Angles({ question, extra, thinking, locked, problem, onSuggest, onAsk, onClose, onWriteOwn }: {
  question: StarterQuestion
  extra: string[]
  thinking: boolean
  /** 有请求在跑（可能是别的卡片发起的），先不让再发。 */
  locked: boolean
  problem?: string
  onSuggest: () => void
  onAsk: (question: string) => void
  onClose: () => void
  onWriteOwn: () => void
}) {
  const t = useT(componentsCopy)
  const angles = question.angles ?? []

  return (
    <Frame dense className="w-full">
      <FrameHeader className="flex-row items-center justify-between gap-2">
        <FrameTitle>{t('starterOptionsTitle', { question: question.label })}</FrameTitle>
        <Button variant="ghost" size="icon-sm" aria-label={t('starterOptionsClose')} onClick={onClose}>
          <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} aria-hidden="true" />
        </Button>
      </FrameHeader>
      <FramePanel className="divide-y p-0">
        {angles.map((a) => (
          <button key={a.text} type="button" className={ANGLE_ROW} onClick={() => onAsk(a.text)}>{a.label}</button>
        ))}
        {extra.map((text, i) => (
          // AI 给的只是一个角度，单独发出去缺主语，要接在原问题后面。
          <button key={`${i}-${text}`} type="button" className={ANGLE_ROW} onClick={() => onAsk(question.label + t('starterAngleJoin') + text)}>
            <span className="flex-1">{text}</span>
            <Badge variant="info-light" size="sm">AI</Badge>
          </button>
        ))}
        {question.suggest && (
          <button type="button" disabled={locked} className={cn(ANGLE_ROW, 'text-muted-foreground disabled:cursor-not-allowed')} onClick={onSuggest}>
            <HugeiconsIcon
              icon={thinking ? Loading03Icon : SparklesIcon}
              strokeWidth={2}
              aria-hidden="true"
              className={cn('size-4 shrink-0', thinking && 'animate-spin')}
            />
            <span className="flex-1">{thinking ? t('starterMoreAnglesBusy') : t('starterMoreAngles')}</span>
            {problem && <span role="alert" className="text-xs text-destructive">{problem}</span>}
          </button>
        )}
        <button type="button" className={cn(ANGLE_ROW, 'text-muted-foreground')} onClick={onWriteOwn}>
          {t('starterOptionsCustom')}
        </button>
      </FramePanel>
    </Frame>
  )
}

function RecentThreads({ threads, onOpen, onDelete }: {
  threads: ThreadSummary[]
  onOpen: (id: string) => void
  onDelete?: (id: string) => void
}) {
  const t = useT(componentsCopy)
  return (
    <section aria-labelledby="recent-threads" className="mx-auto w-full max-w-2xl">
      <h3 id="recent-threads" className="mb-1 px-2 text-xs font-medium text-muted-foreground">{t('recentThreads')}</h3>
      <ul>
        {threads.map((thread) => (
          <li key={thread.id} className="group/row flex items-center rounded-md hover:bg-accent/40">
            <button
              type="button"
              onClick={() => onOpen(thread.id)}
              className="flex min-w-0 flex-1 items-baseline gap-3 rounded-md px-2 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="flex-1 truncate text-sm">{thread.title}</span>
              <ThreadMeta thread={thread} className="shrink-0" />
            </button>
            {onDelete && (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t('deleteThreadAria', { title: thread.title })}
                onClick={() => onDelete(thread.id)}
                // 触屏没有悬停，一直显示。
                className="text-muted-foreground hover:text-destructive focus-visible:opacity-100 md:opacity-0 md:group-hover/row:opacity-100"
              >
                <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} aria-hidden="true" />
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

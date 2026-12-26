// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { CopyIcon, PlusIcon } from '@hugeicons/core-free-icons'
import { toast } from 'sonner'

import { Badge } from '@/components/reui/badge'
import { Button } from '@/components/ui/button'
import { useT } from '@/lib/i18n'
import { commonCopy } from '@/locales/common'
import { componentsCopy } from '@/locales/components'
import { AskBox } from './ask-box'
import { StartView } from './start-view'
import { ThreadMenu } from './thread-menu'
import type { StarterGroup, ThreadSummary } from './types'

/*
 * 智能查询的外观：会话栏、一问一答、提问框。状态全在 ChatPage，这里只管摆放。
 * 整页滚动，没有自己的滚动区；还没提问时换成 StartView，提问框跟着挪到中间。
 */
export function ChatPanel({
  turns, answers, busy, activity, title, threads, activeThreadId, starters, heading, overview,
  scope, placeholder, onAsk, onStop, onNew, onOpenThread, onDeleteThread,
}: {
  turns: { id: string; question: string }[]
  /** 和 turns 一一对应的回答卡。 */
  answers: ReactNode[]
  busy: boolean
  /** 正在做什么，念给读屏听；屏幕上由回答卡自己写。 */
  activity: string
  title: string
  threads: ThreadSummary[]
  activeThreadId: string | null
  starters: StarterGroup[]
  heading: string
  overview: ReactNode
  scope: ReactNode
  placeholder: string
  onAsk: (question: string) => void
  onStop: () => void
  onNew: () => void
  onOpenThread: (id: string) => void
  onDeleteThread?: (id: string) => void
}) {
  const t = useT(componentsCopy)
  const [draft, setDraft] = useState<string>()
  useFollowBottom(turns.length)

  const askBox = (
    <AskBox
      busy={busy}
      placeholder={placeholder}
      scope={scope}
      draft={draft}
      // 提问框换位置时会重新挂载，草稿留着就会再填回来，或带进别的会话。
      onDraftTaken={() => setDraft(undefined)}
      onAsk={onAsk}
      onStop={onStop}
    />
  )

  return (
    <div className="flex flex-1 flex-col">
      <div className="sticky top-(--header-height) z-10 flex h-12 items-center gap-2 bg-background/90 px-2 backdrop-blur-sm">
        <ThreadMenu title={title} threads={threads} activeId={activeThreadId} onOpen={onOpenThread} />
        {busy && <Badge variant="primary-light" size="sm">{t('inProgress')}</Badge>}
        <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label={t('newThreadAria')} title={t('newThreadAria')} onClick={onNew}>
          <HugeiconsIcon icon={PlusIcon} strokeWidth={2} aria-hidden="true" />
        </Button>
      </div>

      {turns.length === 0 ? (
        <StartView
          heading={heading}
          overview={overview}
          askBox={askBox}
          groups={starters}
          threads={threads}
          onAsk={onAsk}
          onDraft={setDraft}
          onOpenThread={onOpenThread}
          onDeleteThread={onDeleteThread}
        />
      ) : (
        // 回答里有多列的结果表，所以比首页宽。
        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 pt-4 pb-4">
          <ol className="flex flex-1 flex-col gap-8">
            {turns.map((turn, i) => (
              <li key={turn.id} className="space-y-4">
                <Question text={turn.question} />
                <div role="group" aria-label="Copilot">{answers[i]}</div>
              </li>
            ))}
          </ol>
          {askBox}
        </div>
      )}
      <p role="status" className="sr-only">{busy ? activity : ''}</p>
    </div>
  )
}

function Question({ text }: { text: string }) {
  const c = useT(commonCopy)
  const t = useT(componentsCopy)
  const copy = async () => {
    try {
      // 走 http 访问时浏览器不提供 clipboard，这里会抛，和写入失败一样提示。
      await navigator.clipboard.writeText(text)
      toast(c('copied'))
    } catch {
      toast.error(t('copyFailed'))
    }
  }
  return (
    <div role="group" aria-label={t('speakerMe')} className="group/question flex items-center justify-end gap-1">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={c('copy')}
        onClick={() => void copy()}
        className="text-muted-foreground focus-visible:opacity-100 md:opacity-0 md:group-hover/question:opacity-100"
      >
        <HugeiconsIcon icon={CopyIcon} strokeWidth={2} aria-hidden="true" />
      </Button>
      <p className="max-w-[85%] rounded-xl bg-muted px-4 py-2.5 text-sm break-words whitespace-pre-wrap sm:max-w-2xl">{text}</p>
    </div>
  )
}

/*
 * 回答在变长时让页面停在底部，前提是人本来就在底部附近；往上翻了就不再拉回来。
 * 发新问题时总是到底。首页（0 轮）不跟，否则矮屏上一进来就看不到标题。
 */
function useFollowBottom(turnCount: number) {
  const near = useRef(true)
  useEffect(() => {
    const track = () => {
      const { scrollHeight } = document.documentElement
      near.current = scrollHeight - window.scrollY - window.innerHeight <= 160
    }
    window.addEventListener('scroll', track, { passive: true })
    return () => window.removeEventListener('scroll', track)
  }, [])
  useEffect(() => {
    near.current = true
  }, [turnCount])
  // 特意不写依赖：进度、结果、展开的表都会改变高度，每次渲染后都要看一眼。
  useEffect(() => {
    if (turnCount > 0 && near.current) window.scrollTo({ top: document.documentElement.scrollHeight })
  })
}

// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { ArrowUp01Icon, StopIcon } from '@hugeicons/core-free-icons'

import { Frame, FrameHeader, FramePanel } from '@/components/reui/frame'
import { Button } from '@/components/ui/button'
import { useT } from '@/lib/i18n'
import { componentsCopy } from '@/locales/components'

/*
 * 提问框。上面一条放提问的前提（索引、时间范围、深度思考），下面是输入区。
 * 回答还在生成时也能接着打字，只是右下角的发送换成停止。
 */
export function AskBox({ busy, placeholder, scope, draft, onDraftTaken, onAsk, onStop }: {
  busy: boolean
  placeholder: string
  scope: ReactNode
  /** 放进输入框等人接着写的一句话。 */
  draft?: string
  /** 草稿已经落进输入框，外面不用再留着。 */
  onDraftTaken: () => void
  onAsk: (question: string) => void
  onStop: () => void
}) {
  const t = useT(componentsCopy)
  const input = useRef<HTMLTextAreaElement>(null)
  const [text, setText] = useState('')
  const question = text.trim()
  const ready = question !== ''

  useEffect(() => {
    if (!draft) return
    setText(draft)
    input.current?.focus()
    onDraftTaken()
  }, [draft, onDraftTaken])

  const ask = () => {
    if (!ready) return
    onAsk(question)
    setText('')
    input.current?.focus()
  }

  return (
    <div className="w-full">
      <label htmlFor="copilot-composer" className="sr-only">{t('askCopilot')}</label>
      <Frame dense spacing="sm" className="w-full">
        <FrameHeader className="flex-row flex-wrap items-center gap-1 py-1.5">{scope}</FrameHeader>
        <FramePanel className="p-0 transition-colors focus-within:border-ring">
          <form
            className="flex items-end gap-2 p-2"
            onSubmit={(e) => {
              e.preventDefault()
              ask()
            }}
          >
            <textarea
              id="copilot-composer"
              ref={input}
              rows={2}
              value={text}
              placeholder={placeholder}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                // 输入法选词也会触发回车，那一下不能把话发出去。
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  ask()
                }
              }}
              className="field-sizing-content max-h-48 min-h-14 flex-1 resize-none bg-transparent px-2 py-1.5 text-base outline-none placeholder:text-muted-foreground md:text-sm"
            />
            {busy ? (
              <Button type="button" variant="outline" size="icon-sm" aria-label={t('stopGenerating')} title={t('stopGenerating')} onClick={onStop}>
                <HugeiconsIcon icon={StopIcon} strokeWidth={2} aria-hidden="true" />
              </Button>
            ) : (
              <Button type="submit" size="icon-sm" disabled={!ready} aria-label={t('send')} title={t('send')}>
                <HugeiconsIcon icon={ArrowUp01Icon} strokeWidth={2} aria-hidden="true" />
              </Button>
            )}
          </form>
        </FramePanel>
      </Frame>
    </div>
  )
}

// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf-8')

describe('智能查询的对话面', () => {
  const page = read('../../../pages/ChatPage.tsx')

  it('删除会话先确认，viewer 不给删除入口', () => {
    expect(page).toMatch(/onDeleteThread=\{\s*writeGate\.allowed/)
    expect(page).toContain("t('deleteThreadTitle')")
  })

  it('保存查询不用 window.prompt', () => {
    expect(page).not.toContain('window.prompt')
    expect(page).toContain("t('saveQueryTitle')")
  })

  it('复制问题失败时有提示，不会静默', () => {
    expect(read('./chat-panel.tsx')).toContain("toast.error(t('copyFailed'))")
  })
})

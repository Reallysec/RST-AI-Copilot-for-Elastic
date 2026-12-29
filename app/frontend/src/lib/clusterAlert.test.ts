// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from './api'
import { originalAlert } from './clusterAlert'

const cluster = {
  alert_ids: ['a1', 'a2'], subject_field: 'user.name', subject_value: 'j.chen',
  rule_id: 'r1', attack_intent: 'Encoded PowerShell',
}
const stored = { '@timestamp': '2026-12-29T15:26:54Z', process: { command_line: 'powershell -enc' } }

afterEach(() => vi.restoreAllMocks())

describe('originalAlert', () => {
  it('reads the newest stored alert by id, so its time and evidence reach the investigation', async () => {
    const execute = vi.spyOn(api, 'execute').mockResolvedValue({ hits: { hits: [{ _source: stored }] } })
    expect(await originalAlert(cluster, 'alerts', [])).toEqual(stored)
    expect(execute.mock.calls[0][0]).toMatchObject({
      index: 'alerts', dsl: { query: { ids: { values: ['a1', 'a2'] } }, size: 1 },
    })
  })

  it('uses the newest pasted alert without asking Elasticsearch', async () => {
    const execute = vi.spyOn(api, 'execute')
    const older = { _id: 'a1', _source: { '@timestamp': '2026-12-28T00:00:00Z' } }
    expect(await originalAlert(cluster, 'alerts', [older, { _id: 'a2', _source: stored }])).toEqual(stored)
    expect(execute).not.toHaveBeenCalled()
  })

  it('falls back to the summary when the alert cannot be read', async () => {
    vi.spyOn(api, 'execute').mockRejectedValue(new Error('403'))
    expect(await originalAlert(cluster, 'alerts', [])).toMatchObject({ user: { name: 'j.chen' }, rule: { id: 'r1' } })
  })
})

// SPDX-License-Identifier: AGPL-3.0-only
// SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
import { api } from './api'
import { expandPath } from './handoff'

type ClusterRef = {
  alert_ids: string[]
  subject_field: string
  subject_value: string
  rule_id: string
  attack_intent: string
}

function timeOf(doc: Record<string, unknown>): number {
  return Date.parse(String(doc['@timestamp'] ?? '')) || 0
}

/** The cluster's newest alert as it was stored. The investigation needs its real
 * time (to look at the right window) and its evidence; the summary has neither.
 * Falls back to the summary when the alert is gone or carried no id. */
export async function originalAlert(
  c: ClusterRef, index: string, pasted: Record<string, unknown>[],
): Promise<Record<string, unknown>> {
  const ids = c.alert_ids.map(String)
  const [local] = pasted
    .filter((a) => a?._id != null && ids.includes(String(a._id)))
    .map((a) => (a._source && typeof a._source === 'object' ? (a._source as Record<string, unknown>) : a))
    .sort((a, b) => timeOf(b) - timeOf(a))
  if (local) return local
  if (ids.length > 0) {
    try {
      const r = await api.execute({
        index, dsl: { query: { ids: { values: ids } }, size: 1, sort: [{ '@timestamp': 'desc' }] },
      })
      const src = r.hits?.hits?.[0]?._source
      if (src && typeof src === 'object') return src as Record<string, unknown>
    } catch {
      // Fall through: investigating from the summary beats not opening at all.
    }
  }
  return clusterToAlert(c)
}

/** Synthesise an alert doc from a cluster summary, for when the original alert
 * cannot be read. Shared by the card + compare tray. */
export function clusterToAlert(c: ClusterRef): Record<string, unknown> {
  return {
    ...expandPath(c.subject_field, c.subject_value),
    rule: { id: c.rule_id, name: c.attack_intent },
    'kibana.alert.rule.name': c.attack_intent,
    event: { action: c.attack_intent },
  }
}

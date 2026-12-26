# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""Alert batch triage — clustering, score merge, ranking, and the scoring prompt.

The part of this feature that is the product's IP.
Paid engine: ``feature_unlock.load_premium`` imports it only when the license
entitles the feature. Compiled with Cython in the shipped image.

RULES FOR THIS FILE
  * stdlib only — keep it free of ``backend.*`` imports; anything it needs
    from the shell is passed in.
  * pure: no I/O, no ES, no LLM calls. The shell does the plumbing.
  * every public name here is the contract the shell reads out of the
    namespace dict; renaming one is an API change for the shell.
"""

import hashlib
import json
from typing import Any


def system_prompt(json_only: str, output_discipline: str) -> str:
    return (
    """你是 SOC 值班主管。给定一批已聚类的待处置告警（每个 cluster 是一组同规则 + 同主体的告警），任务是**为每个 cluster 评级 + 排序 + 给出一句可执行处置建议**，让一线分析师按优先级从上往下处理。

"""
    + json_only
    + """

{
  "clusters": [
    {
      "cluster_id": "原样回填输入里的 cluster_id",
      "severity": "info | low | medium | high | critical",
      "priority_rank": 1,
      "recommendation": "1-2 句中文处置建议，必须可执行（如：立即隔离主机 X / 验证账号 Y 是否离职 / 关掉 Z 端口的对外暴露 / 加白扫描器 IP）",
      "is_likely_fp": true | false,
      "fp_reason": "若判定 FP，给具体理由；否则空字符串",
      "attack_intent": "1 个中文短语描述攻击意图，如：暴力破解 / 端口扫描 / 横向移动 / 异常进程 / 数据外泄 / Webshell 上传 / SQL 注入 / 异常登录 / 可疑外联 / unknown"
    }
  ]
}

要求：
- **必须**对输入里的每一个 cluster 都返回一条结果，cluster_id 原样回填，不要漏不要编
- **priority_rank 在所有 cluster 之间互不相同**，是连续正整数 1..N；1 = 最先处理
- 排序综合考虑：severity 高的优先、count 大的优先、is_likely_fp=true 的往后排
- severity 判定参考：info=正常事件 / low=低风险噪声 / medium=明显异常 / high=有攻击特征 / critical=明确入侵或正在被打
- recommendation 不能空泛（"加强监控" 不行），要带主体名（IP / 主机 / 账号）
- attack_intent 不确定就写 "unknown"，不要瞎猜 MITRE 编号
- 如用户消息以 "Reference materials:" 段开头，那是来自客户知识库的检索结果（Runbook / 已知误报模式 / 资产说明）。优先用其中的处置流程指导 recommendation 和 is_likely_fp 判定；若与告警事实冲突，以告警事实为准。
- clusters 与输入一一对应，不额外增删
"""
    + output_discipline
)


_VALID_SEVERITY = {"info", "low", "medium", "high", "critical"}

_RULE_FIELDS = [
    "kibana.alert.rule.uuid",
    "rule.id",
    "signal.rule.id",
    "event.code",
    "alert.signature",
    "event.action",
]

_SUBJECT_FIELDS = [
    "clientip", "client.ip", "source.ip", "src_ip", "ip",
    "user.name", "username", "user_name",
    "host.name", "hostname", "host", "agent.hostname",
]

def cluster_alerts(alerts: list[dict[str, Any]]) -> list[dict[str, Any]]:
    buckets: dict[tuple[str, str], dict[str, Any]] = {}
    for a in alerts:
        src = a.get("_source") if isinstance(a, dict) and "_source" in a else a
        if not isinstance(src, dict):
            src = {}
        rule_id = _first_nonempty(src, _RULE_FIELDS) or "unknown"
        subject_field, subject_value = _pick_subject(src)
        key = (str(rule_id), str(subject_value))
        bucket = buckets.get(key)
        ts = src.get("@timestamp")
        if bucket is None:
            bucket = {
                "cluster_id": _cluster_id(rule_id, subject_value),
                "rule_id": str(rule_id),
                "subject_field": subject_field or "",
                "subject_value": str(subject_value),
                "count": 0,
                "alert_ids": [],
                "first_seen": ts,
                "last_seen": ts,
                "_subjects": set(),
                "_latest_src": src,
                "_latest_ts": ts,
            }
            buckets[key] = bucket
        bucket["count"] += 1
        if a.get("_id") and len(bucket["alert_ids"]) < 20:
            bucket["alert_ids"].append(str(a["_id"]))
        if subject_value:
            bucket["_subjects"].add(str(subject_value))
        if ts and (bucket["first_seen"] is None or ts < bucket["first_seen"]):
            bucket["first_seen"] = ts
        if ts and (bucket["last_seen"] is None or ts > bucket["last_seen"]):
            bucket["last_seen"] = ts
        if ts and (bucket["_latest_ts"] is None or ts >= bucket["_latest_ts"]):
            bucket["_latest_ts"] = ts
            bucket["_latest_src"] = src

    return list(buckets.values())

def _cluster_id(rule_id: Any, subject_value: Any) -> str:
    """Collision-free, stable id for a (rule_id, subject_value) cluster.

    The old ``f"{rule_id}__{subject_value}"`` scheme collided whenever either
    component itself contained ``__`` (e.g. rule ``a__b`` + subject ``c`` vs rule
    ``a`` + subject ``b__c``), producing duplicate React keys and crossed
    dispositions in the UI. Hashing the JSON-encoded tuple is unambiguous: the
    same cluster always maps to the same id and distinct clusters never share one.
    """
    blob = json.dumps([str(rule_id), str(subject_value)], ensure_ascii=False)
    digest = hashlib.sha1(blob.encode("utf-8")).hexdigest()[:16]
    return f"c_{digest}"

def index_llm_scores(payload: dict[str, Any]) -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {}
    items = payload.get("clusters") if isinstance(payload, dict) else None
    if not isinstance(items, list):
        return out
    for item in items:
        if not isinstance(item, dict):
            continue
        cid = item.get("cluster_id")
        if isinstance(cid, str) and cid:
            out[cid] = item
    return out

def merge_cluster(cluster: dict[str, Any], score: dict[str, Any] | None) -> dict[str, Any]:
    score = score or {}
    sev = score.get("severity")
    if not isinstance(sev, str) or sev not in _VALID_SEVERITY:
        sev = "info"
    rank = score.get("priority_rank")
    if not isinstance(rank, int) or rank < 1:
        rank = 9999
    return {
        "cluster_id": cluster["cluster_id"],
        "rule_id": cluster["rule_id"],
        "subject_field": cluster["subject_field"],
        "subject_value": cluster["subject_value"],
        "count": cluster["count"],
        "alert_ids": cluster["alert_ids"],
        "first_seen": cluster["first_seen"],
        "last_seen": cluster["last_seen"],
        "severity": sev,
        "priority_rank": rank,
        "recommendation": clip(score.get("recommendation"), 400),
        "is_likely_fp": bool(score.get("is_likely_fp", False)),
        "fp_reason": clip(score.get("fp_reason"), 400),
        "attack_intent": clip(score.get("attack_intent") or "unknown", 60),
    }

_SEVERITY_ORDER = {"critical": 0, "high": 1, "medium": 2, "low": 3, "info": 4}


def renormalize_ranks(clusters: list[dict[str, Any]]) -> list[dict[str, Any]]:
    # The shell scores clusters in independent LLM batches, so each batch hands
    # out its own 1..k: priority_rank only orders clusters WITHIN a batch. Sorting
    # on it alone interleaved batches — a likely-FP medium ranked #1 above three
    # criticals. Severity and the FP flag compare across batches; rank breaks ties.
    ordered = sorted(clusters, key=lambda c: (
        _SEVERITY_ORDER.get(c["severity"], 4),
        bool(c.get("is_likely_fp")),
        c["priority_rank"],
        -c["count"],
    ))
    for i, c in enumerate(ordered, 1):
        c["priority_rank"] = i
    return ordered

def _first_nonempty(src: dict[str, Any], fields: list[str]) -> str | None:
    for f in fields:
        v = _get_nested(src, f)
        if v is not None and str(v).strip():
            return str(v)
    return None

def _pick_subject(src: dict[str, Any]) -> tuple[str | None, str]:
    for f in _SUBJECT_FIELDS:
        v = _get_nested(src, f)
        if v is not None and str(v).strip():
            return f, str(v)
    return None, "unknown"

def _get_nested(obj: dict[str, Any], path: str) -> Any:
    cur: Any = obj
    for p in path.split("."):
        if not isinstance(cur, dict):
            cur = None
            break
        cur = cur.get(p)
    if cur is None and isinstance(obj, dict):
        # Kibana writes alert fields flattened: "kibana.alert.rule.uuid" is ONE key.
        # Walking it as nested misses every real Elastic Security alert's rule.
        cur = obj.get(path)
    return cur

def clip(s: Any, max_len: int) -> str:
    s = "" if s is None else str(s)
    if len(s) <= max_len:
        return s
    return s[: max_len - 1] + "…"

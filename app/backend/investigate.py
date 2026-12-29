# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""Alert investigation: take an alert document, gather context from ES, ask LLM
for a SOC-style structured analysis (timeline, attack chain, MITRE mapping,
recommendations).
"""

import logging
import re
from collections.abc import Awaitable, Callable
from datetime import datetime, timedelta, timezone
from typing import Any

from .enrich.prompt_context import asset_context_block
from .es_client import get_es
from .field_masking import mask_doc
from .llm import parse_json
from . import index_whitelist, llm_reasoning, output_lang
from .llm_router import get_router
from .prompts import investigate_system_prompt, build_investigate_prompt
from .rag import augment_prompt_meta
from .settings import product_tz, tz_is_utc

logger = logging.getLogger("rst.investigate")

# Optional per-stage progress callback for the SSE streaming endpoint. When None
# (the default non-streaming callers), every emit is a no-op — behaviour is
# unchanged. Event shape: {"type":"stage","key","label","status","detail"?}.
ProgressCb = Callable[[dict[str, Any]], Awaitable[None]] | None


# English stage names by key; callers pass the Chinese label (the frontend shows `label` as is).
_STAGE_EN = {
    "context": "Fetching alert context",
    "enrich": "Asset / identity enrichment",
    "rag": "Knowledge base search",
    "retrieve": "Gathering evidence",
    "analyze": "AI analysis",
}


async def emit_stage(
    progress: ProgressCb, key: str, label: str, status: str, detail: str | None = None
) -> None:
    """Push one pipeline-stage marker to the progress sink, if any. Best-effort:
    a failing sink (client gone) must never break the investigation itself."""
    if progress is None:
        return
    label = output_lang.t(label, _STAGE_EN.get(key, label))
    evt: dict[str, Any] = {"type": "stage", "key": key, "label": label, "status": status}
    if detail is not None:
        evt["detail"] = detail
    try:
        await progress(evt)
    except Exception as e:  # noqa: BLE001
        logger.debug("progress emit failed (%s); ignoring", e)


_VALID_SEVERITY = {"info", "low", "medium", "high", "critical"}
_VALID_CONFIDENCE = {"low", "medium", "high"}

# Heuristic — find a "subject" entity to query for related logs.
_SUBJECT_FIELDS = [
    "clientip", "client.ip", "source.ip", "src_ip", "ip",
    "user.name", "username", "user_name",
    "host.name", "hostname", "host", "agent.hostname",
]


async def investigate_alert(
    alert: dict[str, Any], index: str, window_minutes: int = 30,
    progress: ProgressCb = None,
    reasoning: str | None = None,
) -> dict[str, Any]:
    """Investigate an alert: gather context, call LLM, normalize output.

    `progress`, when given, receives a stage marker between each pipeline step so
    the SSE endpoint can render a live checklist; None (the default) is a no-op.
    """
    alert_src = alert.get("_source") if isinstance(alert, dict) and "_source" in alert else alert
    if not isinstance(alert_src, dict):
        alert_src = {}

    await emit_stage(progress, "context", "拉取告警上下文", "active")
    context = await _gather_context(alert_src, index, window_minutes)
    await emit_stage(progress, "context", "拉取告警上下文", "done",
                     output_lang.t(f"{len(context)} 条", f"{len(context)} events"))

    # Apply field masking based on license tier (cloud / private / airgapped).
    # `_gather_context` runs against ES with full data; only the LLM payload is masked.
    masked_alert = localize_times(mask_doc(alert_src))
    masked_context = [
        {"_id": h.get("_id"), "_source": localize_times(mask_doc(h.get("_source", {})))}
        for h in context
    ]

    user_prompt = build_investigate_prompt(masked_alert, masked_context, index)
    await emit_stage(progress, "enrich", "资产/身份富化", "active")
    block = await asset_context_block(alert_src)
    await emit_stage(progress, "enrich", "资产/身份富化", "done")
    if block:
        user_prompt = f"资产语境:\n{block}\n\n{user_prompt}"
    await emit_stage(progress, "rag", "知识库检索", "active")
    user_prompt, rag_used = await augment_prompt_meta(user_prompt, top_k=5)
    await emit_stage(progress, "rag", "知识库检索", "done",
                     output_lang.t(f"{rag_used} 段", f"{rag_used} passages"))
    await emit_stage(progress, "analyze", "AI 分析中", "active")
    # Best-effort: a provider outage/timeout or an empty/unparseable LLM reply
    # must not 500 (and with temperature=0 a retry would just reproduce it).
    # Degrade to a structurally-valid result flagged `degraded=true` so the UI
    # still renders. The raw model output stays in the server log only — never
    # in the response. The provider call is INSIDE the try so a transport error
    # degrades the same way an unparseable reply does.
    system_prompt = investigate_system_prompt()

    raw = ""
    try:
        resp, _provider = await get_router().chat_completion(
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            temperature=0,
            reasoning=llm_reasoning.from_request(reasoning, "high"),  # 告警调查：付费引擎
        )
        if not resp.choices:
            raise ValueError("model returned no choices")
        raw = resp.choices[0].message.content or ""
        payload = parse_json(raw)
        result = _normalize(payload, len(context))
        result["degraded"] = False
    except Exception as e:  # noqa: BLE001
        logger.warning(
            "investigate LLM call/output failed (%s); raw output (first 1500 chars): %s",
            e, raw[:1500],
        )
        result = _degraded_result(len(context))
    result["rag_chunks_used"] = rag_used
    return result


def _degraded_result(context_count: int) -> dict[str, Any]:
    """Structurally-valid fallback when the LLM output can't be parsed.

    Mirrors `_normalize`'s shape so the frontend renders normally. Carries no
    raw model output — only a generic, user-facing explanation.
    """
    result = _normalize({}, context_count)
    result["degraded"] = True
    result["summary"] = output_lang.t(
        "模型本次输出无法解析,未能生成调查结论。请重试,或换一条告警再试。",
        "The model's output could not be parsed, so no conclusion was produced. "
        "Retry, or try another alert.",
    )
    return result


def _subject_clause(field: str, value: str | list[str]) -> dict[str, Any]:
    """Exact match on the alert subject, whichever way the field is mapped.

    Dynamic mapping makes `text` + `.keyword`; ECS data streams map `keyword` or
    `ip` directly, with no subfield. Elasticsearch answers a term on a missing
    field with 0 hits, not an error, so both must be asked in one query — which
    also covers a pattern that spans both kinds of index. The bare field counts
    only where the subfield is absent, so a `text` field is not matched by word.
    """
    kw = f"{field}.keyword"
    values = value if isinstance(value, list) else [value]
    return {"bool": {"minimum_should_match": 1, "should": [
        {"terms": {kw: values}},
        {"bool": {"filter": [{"terms": {field: values}}],
                  "must_not": [{"exists": {"field": kw}}]}},
    ]}}


def _subject(alert_src: dict[str, Any]) -> tuple[str, list[str]] | None:
    """The entity to look up, as (field, values). An object (`host: {...}`) is not a value."""
    for field in _SUBJECT_FIELDS:
        v = _get_nested(alert_src, field)
        values = [str(x) for x in (v if isinstance(v, list) else [v])
                  if x is not None and not isinstance(x, (dict, list)) and str(x).strip()]
        if values:
            return field, values
    return None


_ALERT_INDEX = re.compile(r"^(\.internal)?\.(alerts|siem-signals)-")
_BACKING_INDEX = re.compile(r"^\.ds-(.+)-\d{4}\.\d{2}\.\d{2}-\d{6,}$")


def _source_indices(alert_src: dict[str, Any], index: str) -> list[str]:
    """Where the events behind an Elastic Security alert live; [] when `index` is
    already a log index or the alert does not say.

    The UI sends the index the ALERT came from. Searching only there finds other
    alerts, never the logs. The alert names its rule's index patterns and the
    index of the event that fired it. Both come from the document, which a caller
    can write, so each one passes the same gate as an index in a request.
    """
    if not any(_ALERT_INDEX.match(i.strip()) for i in index.split(",")):
        return []
    found: list[str] = []
    for path in ("kibana.alert.rule.parameters.index", "kibana.alert.rule.indices", "signal.rule.index"):
        v = _get_nested(alert_src, path)
        found += v if isinstance(v, list) else [v]
    for path in ("kibana.alert.ancestors", "signal.ancestors"):
        v = _get_nested(alert_src, path)
        found += [a.get("index") for a in (v if isinstance(v, list) else [v]) if isinstance(a, dict)]
    wl = index_whitelist.get()
    out: list[str] = []
    for name in found:
        # "-pattern" only narrows a wildcard in the same list; a comma would hide a second name.
        if not isinstance(name, str) or not name.strip() or name.startswith("-") or "," in name:
            continue
        name = name.strip()
        m = _BACKING_INDEX.match(name)
        name = m.group(1) if m else name
        if name in out or _ALERT_INDEX.match(name):
            continue
        if index_whitelist.blocked_owned(name) or not wl.is_allowed(name):
            continue
        out.append(name)
    return out[:20]


async def related_hits(
    alert_src: dict[str, Any], index: str, window_minutes: int, size: int
) -> list[dict[str, Any]]:
    """Raw ES hits around the alert's subject and time, newest first. Best-effort.

    For an alert from an alerts index the logs behind it are searched first, and
    the alerts index itself only when they give nothing.
    """
    subject = _subject(alert_src)
    if subject is None:
        return []
    body = {
        "query": {"bool": {"filter": [
            {"range": {"@timestamp": _time_bounds(alert_src, window_minutes)}},
            _subject_clause(*subject),
        ]}},
        "size": size,
        "sort": [{"@timestamp": "desc"}],
    }
    sources = _source_indices(alert_src, index)
    for target in ([",".join(sources)] if sources else []) + [index]:
        try:
            # A rule often lists patterns this cluster has no index for.
            opts = {} if target == index else {"ignore_unavailable": True}
            resp = await get_es().search(index=target, body=body, **opts)
        except Exception as e:
            logger.warning("context query failed for %s in %s: %s", subject[0], target, e)
            continue
        hits = (resp.body.get("hits") or {}).get("hits") or []
        if hits:
            return hits
    return []


async def _gather_context(
    alert_src: dict[str, Any], index: str, window_minutes: int, top_n: int = 12
) -> list[dict[str, Any]]:
    """Pull related logs around the alert subject + time. Best-effort; tolerant of failures."""
    hits = await related_hits(alert_src, index, window_minutes, top_n)
    return [{"_id": h.get("_id"), "_source": h.get("_source", {})} for h in hits]


# An Elastic Security alert's own @timestamp is when the rule ran; the event is older.
_TS_FIELDS = ["kibana.alert.original_time", "signal.original_time", "@timestamp", "timestamp", "event.created", "event.ingested", "time"]


def _time_bounds(alert_src: dict[str, Any], window_minutes: int) -> dict[str, str]:
    """Context time range, anchored on the ALERT'S OWN timestamp (event time) —
    a symmetric ±window around when it happened — not `now`. Investigating a
    historical alert must gather logs from *that* period; anchoring on `now`
    silently returns nothing whenever the data is older than the window (the
    single biggest cause of empty investigation context). Falls back to
    `now-window` only when the alert carries no parseable timestamp."""
    raw = None
    for f in _TS_FIELDS:
        v = _get_nested(alert_src, f)
        if v is not None and str(v).strip():
            raw = str(v).strip()
            break
    if raw:
        try:
            ts = datetime.fromisoformat(raw.replace("Z", "+00:00"))
            if ts.tzinfo is None:
                ts = ts.replace(tzinfo=timezone.utc)
            lo = (ts - timedelta(minutes=window_minutes)).isoformat()
            hi = (ts + timedelta(minutes=window_minutes)).isoformat()
            return {"gte": lo, "lte": hi}
        except (ValueError, TypeError):
            logger.debug("unparseable alert timestamp %r; falling back to now-window", raw)
    return {"gte": f"now-{window_minutes}m"}


def _get_nested(obj: Any, path: str) -> Any:
    """Value at a dotted path. Any part of it may be ONE key: Kibana writes
    "kibana.alert.rule.name" flat, some shippers write "user.name" flat."""
    if not isinstance(obj, dict):
        return None
    if obj.get(path) is not None:
        return obj[path]
    parts = path.split(".")
    for i in range(1, len(parts)):
        head = ".".join(parts[:i])
        if head in obj:
            v = _get_nested(obj[head], ".".join(parts[i:]))
            if v is not None:
                return v
    return None


# 时间线里的 time 会被 ES 当日期字段。模型有时写的是一个区间
# （"2026-09-05T23:49:17Z ~ 23:50:05Z"），整条记录会被 ES 以
# document_parsing_exception 拒掉 —— 结果照常显示，归档却静悄悄地没了。
_ISO_PREFIX = re.compile(
    r"^\s*(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})?)"
)


# UTC clock times the model copied out of the evidence into prose: "18:29:00Z",
# "2026-10-09T18:29:00Z", "17:58:00Z～17:59:18Z". The trailing lookahead is not
# \b on purpose — \b treats CJK as word chars, so "18:41Z期间" would not match.
_UTC_CLOCK = re.compile(
    r"(?:(\d{4}-\d{2}-\d{2})[T ])?(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?Z(?![A-Za-z0-9])"
)


# A whole value that is a UTC instant: "2026-10-09T18:29:00Z", "…T18:29:00.123+00:00".
_UTC_ISO = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]00:?00)$")


def localize_times(obj: Any) -> Any:
    """Evidence for the model, with every UTC timestamp rewritten in the deployment zone.

    Same instant, local wall clock: "2026-10-09T18:29:00Z" → "2026-10-10T02:29:00+08:00".
    The model reads the clock it is shown and copies it into its prose — asking it
    to convert (prompts._local_clock_rule) still left bare UTC like "审计 18:41-02:43"
    with no Z to catch afterwards. ES accepts the offset form, so ranges the model
    builds from these values still hit. UTC deployments get the object back untouched.
    """
    tz = product_tz()
    if tz_is_utc(tz):
        return obj

    def walk(v: Any) -> Any:
        if isinstance(v, dict):
            return {k: walk(x) for k, x in v.items()}
        if isinstance(v, list):
            return [walk(x) for x in v]
        if isinstance(v, str) and _UTC_ISO.match(v):
            try:
                ts = datetime.fromisoformat(v.replace("Z", "+00:00"))
            except ValueError:
                return v
            return ts.astimezone(tz).isoformat(timespec="milliseconds" if "." in v else "seconds")
        return v

    return walk(obj)


def _localize_utc(text: str) -> str:
    """Rewrite UTC clock times in model prose into the deployment zone.

    The prompt asks for local times (prompts._local_clock_rule), but a real run
    still wrote the whole attack chain in UTC next to a local timeline — two
    clocks in one dialog. This is the deterministic backstop. `timeline[].time`
    is NOT passed through here: it stays the raw ISO value the UI converts.
    """
    tz = product_tz()
    if not text or tz_is_utc(tz):
        return text

    matches = list(_UTC_CLOCK.finditer(text))
    dated = [(m.start(), m.group(1)) for m in matches if m.group(1)]

    def day_for(pos: int) -> datetime:
        # A dateless "12:00Z" takes the nearest dated time's day (the one before
        # it, else the first after), so it gets that day's offset: under DST a
        # fixed reference date put it an hour off its dated neighbour.
        before = [d for p, d in dated if p < pos]
        for d in ([before[-1]] if before else []) + [d for _, d in dated]:
            try:
                return datetime.strptime(d, "%Y-%m-%d")
            except ValueError:
                continue
        return datetime.now(timezone.utc).replace(tzinfo=None)

    def conv(m: re.Match[str]) -> str:
        date, hh, mm, ss = m.group(1), int(m.group(2)), int(m.group(3)), m.group(4)
        # An impossible clock or date ("23:59:60Z", "2026-02-30") is left as the
        # model wrote it. Raising here threw away a finished verdict.
        try:
            base = datetime.strptime(date, "%Y-%m-%d") if date else day_for(m.start())
            utc = base.replace(hour=hh, minute=mm, second=int(ss or 0), tzinfo=timezone.utc)
        except ValueError:
            return m.group(0)
        local = utc.astimezone(tz)
        clock = local.strftime("%H:%M:%S" if ss else "%H:%M")
        return f"{local:%Y-%m-%d} {clock}" if date else clock

    return _UTC_CLOCK.sub(conv, text)


def _split_timeline_time(raw: object) -> tuple[str, str]:
    """(能当日期用的那一段, 剩下的说明文字)。

    认不出日期就整串当说明文字返回，时间留空 —— 空串 ES 收得下，非日期字符串收不下。
    """
    text = str(raw or "").strip()
    if not text:
        return "", ""
    m = _ISO_PREFIX.match(text)
    if not m:
        return "", _clip(text, 80)
    ts = m.group(1)
    rest = text[m.end():].strip(" \t~-–—>至到")
    return ts, _clip(rest, 80)


def _normalize(payload: dict[str, Any], context_count: int) -> dict[str, Any]:
    out: dict[str, Any] = {
        "summary": _clip(_localize_utc(str(payload.get("summary") or "")), 600),
        "alert_type": _clip(payload.get("alert_type") or "unknown", 80),
        "severity": "info",
        "is_likely_false_positive": bool(payload.get("is_likely_false_positive", False)),
        "false_positive_reason": _clip(_localize_utc(str(payload.get("false_positive_reason") or "")), 400),
        "timeline": [],
        "attack_chain": [],
        "mitre_techniques": [],
        "affected_assets": [],
        "recommended_actions": [],
        "confidence": "medium",
        "context_count": context_count,
    }

    sev = payload.get("severity")
    if isinstance(sev, str) and sev in _VALID_SEVERITY:
        out["severity"] = sev
    conf = payload.get("confidence")
    if isinstance(conf, str) and conf in _VALID_CONFIDENCE:
        out["confidence"] = conf

    tl = payload.get("timeline")
    if isinstance(tl, list):
        for item in tl[:8]:
            if isinstance(item, dict):
                ts, extra = _split_timeline_time(item.get("time", ""))
                event = _clip(_localize_utc(str(item.get("event") or "")), 300)
                if extra:
                    # 「23:49:17Z ~ 23:50:05Z」这种区间：前半截当时间，后半截并进
                    # 事件描述，免得为了让 ES 收下就把信息丢了。
                    event = _clip(f"（{_localize_utc(extra)}）{event}", 300)
                out["timeline"].append({"time": ts, "event": event})

    ac = payload.get("attack_chain")
    if isinstance(ac, list):
        for item in ac[:8]:
            if isinstance(item, dict):
                out["attack_chain"].append({
                    "phase": _clip(item.get("phase", ""), 80),
                    "evidence": _clip(_localize_utc(str(item.get("evidence") or "")), 400),
                })

    mt = payload.get("mitre_techniques")
    if isinstance(mt, list):
        for item in mt[:10]:
            if isinstance(item, dict):
                out["mitre_techniques"].append({
                    "id": _clip(item.get("id", ""), 20),
                    "name": _clip(item.get("name", ""), 80),
                    "evidence": _clip(_localize_utc(str(item.get("evidence") or "")), 300),
                })

    aa = payload.get("affected_assets")
    if isinstance(aa, list):
        for item in aa[:10]:
            if isinstance(item, dict):
                out["affected_assets"].append({
                    "type": _clip(item.get("type", ""), 20),
                    "id": _clip(item.get("id", ""), 200),
                })

    ra = payload.get("recommended_actions")
    if isinstance(ra, list):
        # Some models wrap the list once more: [["a", "b"]] was shown as one item, brackets and all.
        ra = [y for x in ra for y in (x if isinstance(x, list) else [x])]
        out["recommended_actions"] = [
            _clip(_localize_utc(str(x)), 300) for x in ra[:6] if x is not None and str(x).strip()
        ]

    return out


def _clip(s: Any, max_len: int) -> str:
    s = "" if s is None else str(s)
    if len(s) <= max_len:
        return s
    return s[: max_len - 1] + "…"

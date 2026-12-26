# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""Language the model writes user-facing text in: follows the analyst's UI language.

The prompts are written in Chinese and several of them say "中文输出" outright.
Rather than fork every prompt, the router appends one directive to the system
message when the caller's language is English; the directive explicitly overrides
the Chinese-output lines above it. Every model call (including the paid engines)
goes through `LLMRouter.chat_completion[_stream]`, so that is the one choke point.

Where the language comes from:
  * a request — the `rst_lang` cookie the frontend writes whenever the UI language
    changes (cookies ride on every same-origin call, SSE included);
  * no request (alert ingest, scheduled reports, baseline sweeps) —
    `RST_OUTPUT_LANG`, default zh.

Stored output (investigation reports, rule designs, triage verdicts) stays in the
language it was generated in; nothing is re-translated on read.
"""

from __future__ import annotations

import contextvars
import os
import re
from typing import Any

COOKIE = "rst_lang"

_lang: contextvars.ContextVar[str | None] = contextvars.ContextVar(
    "rst_output_lang", default=None
)

EN_DIRECTIVE = (
    "Output language: English. Write every human-readable string you produce "
    "(explanations, summaries, reports, verdicts, rule names and descriptions, "
    "recommendations) in English, even where the instructions above ask for Chinese. "
    "That includes short label fields such as the attack intent or alert type, MITRE "
    "phase names and titles: the Chinese examples in the schema only show the kind of "
    "value wanted, so answer with the English equivalent (e.g. Brute force, Port scan, "
    "Initial Access, Privilege Escalation). "
    "Keep JSON keys, Elasticsearch DSL, ES|QL, KQL, field names, index names, rule "
    "names from the data, and other identifiers exactly as they are."
)


def _normalize(value: str | None) -> str | None:
    v = (value or "").strip().lower()
    if v.startswith("en"):
        return "en"
    if v.startswith("zh"):
        return "zh"
    return None


def default_lang() -> str:
    return _normalize(os.environ.get("RST_OUTPUT_LANG")) or "zh"


def set_for_request(value: str | None) -> None:
    """Record the current request's UI language (cookie value); unknown → default."""
    _lang.set(_normalize(value))


def current() -> str:
    return _lang.get() or default_lang()


class Text(str):
    """What t() returns: the picked string, still carrying both versions.

    Lets text that is stored and shown later (a delivery record's error) keep the
    other language too; everywhere else it is just a str."""
    zh: str
    en: str


def t(zh: str, en: str) -> str:
    """Pick the fixed UI/report/notification text for the current language.

    Used for strings the backend renders itself (checkup verdicts, report headings,
    notification templates); model output goes through `with_directive` instead."""
    s = Text(en if current() == "en" else zh)
    s.zh, s.en = zh, en
    return s


# The Chinese label examples in the paid engines' schemas (alert_type,
# attack_intent). The directive asks for English, but the model still copies an
# example now and then; this backstops the ones it copies verbatim.
_LABELS_EN = {
    "暴力破解": "Brute force", "SQL 注入": "SQL injection", "横向移动": "Lateral movement",
    "可疑外联": "Suspicious outbound connection", "内网扫描": "Internal scanning",
    "端口扫描": "Port scan", "异常进程": "Anomalous process", "数据外泄": "Data exfiltration",
    "Webshell 上传": "Webshell upload", "账号泄漏": "Account compromise",
    "异常登录": "Anomalous login",
}


_CJK = re.compile(r"[　-〿一-鿿＀-￯]")


def label(value: Any) -> Any:
    """English form of a schema label the model wrote (partly) in Chinese.

    Seen in practice: the bare example ("可疑外联") and a mixed form
    ("可疑外联 (Suspicious outbound beacon / C2)"). Prefer the model's own English,
    then the known example, then whatever is left without the Chinese."""
    if current() != "en" or not isinstance(value, str) or not _CJK.search(value):
        return value
    m = re.search(r"[(（]([^()（）]*)[)）]", value)
    if m and m.group(1).strip() and not _CJK.search(m.group(1)):
        return m.group(1).strip()
    for zh, en in _LABELS_EN.items():
        if zh in value:
            return en
    return re.sub(r"\s+", " ", _CJK.sub(" ", value)).strip(" -/:·") or value


def with_directive(messages: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Return `messages` with the English directive appended to the system prompt.

    Chinese is what the prompts already ask for, so zh returns the list untouched."""
    if current() != "en":
        return messages
    out = list(messages)
    first = out[0] if out else None
    if first and first.get("role") == "system" and isinstance(first.get("content"), str):
        out[0] = {**first, "content": f"{first['content']}\n\n{EN_DIRECTIVE}"}
    else:
        out.insert(0, {"role": "system", "content": EN_DIRECTIVE})
    return out

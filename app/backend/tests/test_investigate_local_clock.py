# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""调查结论的正文要说部署时区的钟点，不能混进 UTC。

实测一条时间线：条目时间显示 02:35，正文却写「(18:36:20Z) … 18:41 sudo 至 root」，
攻击链也全是 UTC —— 同一个弹窗里两套钟。规则写在用户提示词里。
"""
from __future__ import annotations

import sys
from pathlib import Path

import pytest

_APP = Path(__file__).resolve().parent.parent.parent
if str(_APP) not in sys.path:
    sys.path.insert(0, str(_APP))

from backend import prompts  # noqa: E402

_ALERT = {"@timestamp": "2026-10-09T18:29:00Z", "user": {"name": "svc_backup"}}


def test_local_zone_rule_in_the_investigate_prompt(monkeypatch: pytest.MonkeyPatch):
    # The agentic prompt's half is in tests/ee/test_agentic_investigate.py.
    monkeypatch.setenv("RST_TIMEZONE", "+08:00")
    p = prompts.build_investigate_prompt(_ALERT, [], "idx")
    assert "本部署时区为 +08:00" in p
    assert "不要出现 UTC 时间" in p


@pytest.mark.parametrize("tz", ["", "UTC", "+00:00"])
def test_no_rule_when_deployment_is_utc(monkeypatch: pytest.MonkeyPatch, tz: str):
    monkeypatch.setenv("RST_TIMEZONE", tz)
    assert "本部署时区为" not in prompts.build_investigate_prompt(_ALERT, [], "idx")


# ── 兜底：模型不听话时，正文里带 Z 的 UTC 钟点在 _normalize 里统一换成本地时间 ──
from backend import investigate  # noqa: E402


@pytest.mark.parametrize(
    "src, want",
    [
        ("18:41:00Z sudo: svc_backup", "02:41:00 sudo: svc_backup"),
        ("（18:36:20Z）连续 3 次 sudo 失败", "（02:36:20）连续 3 次 sudo 失败"),
        ("17:58:00Z～17:59:18Z 期间", "01:58:00～01:59:18 期间"),
        ("18:41Z期间提权", "02:41期间提权"),
        ("2026-10-09T18:29:00Z Accepted password", "2026-10-10 02:29:00 Accepted password"),
        ("02:29 登录成功", "02:29 登录成功"),  # already local, no Z: untouched
        ("hash 18:41ZZ", "hash 18:41ZZ"),  # not a clock time
    ],
)
def test_utc_clock_times_become_local(monkeypatch: pytest.MonkeyPatch, src: str, want: str):
    monkeypatch.setenv("RST_TIMEZONE", "+08:00")
    assert investigate._localize_utc(src) == want


def test_normalize_localizes_prose_but_not_timeline_time(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("RST_TIMEZONE", "+08:00")
    out = investigate._normalize(
        {
            "summary": "18:29:00Z 登录成功",
            "timeline": [{"time": "2026-10-09T18:41:00Z", "event": "18:41:00Z sudo 至 root"}],
            "attack_chain": [{"phase": "权限提升", "evidence": "18:41:00Z sudo"}],
            "recommended_actions": ["排查 18:29Z 之后的命令"],
        },
        0,
    )
    assert out["summary"] == "02:29:00 登录成功"
    assert out["timeline"][0] == {"time": "2026-10-09T18:41:00Z", "event": "02:41:00 sudo 至 root"}
    assert out["attack_chain"][0]["evidence"] == "02:41:00 sudo"
    assert out["recommended_actions"] == ["排查 02:29 之后的命令"]


def test_utc_deployment_leaves_text_alone(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("RST_TIMEZONE", "UTC")
    assert investigate._localize_utc("18:41:00Z sudo") == "18:41:00Z sudo"


# ── 根治：证据在交给模型之前就换成本地时间，模型照抄的就是本地钟点 ──
def test_evidence_timestamps_reach_the_model_in_local_time(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("RST_TIMEZONE", "+08:00")
    doc = {
        "@timestamp": "2026-10-09T18:41:00Z",
        "event": {"created": "2026-10-09T18:41:00.123+00:00", "ingested": "2026-10-10T02:41:00+08:00"},
        "hits": [{"_source": {"@timestamp": "2026-10-09T23:59:30Z"}}],
        "message": "sudo at 2026-10-09T18:41:00Z",  # not a whole timestamp value: left as is
        "user": {"name": "svc_backup"},
        "count": 3,
    }
    out = investigate.localize_times(doc)
    assert out["@timestamp"] == "2026-10-10T02:41:00+08:00"
    assert out["event"]["created"] == "2026-10-10T02:41:00.123+08:00"
    assert out["event"]["ingested"] == "2026-10-10T02:41:00+08:00"  # already local
    assert out["hits"][0]["_source"]["@timestamp"] == "2026-10-10T07:59:30+08:00"
    assert out["message"] == doc["message"]
    assert out["user"] == {"name": "svc_backup"} and out["count"] == 3
    assert doc["@timestamp"] == "2026-10-09T18:41:00Z"  # input not mutated


def test_utc_deployment_evidence_untouched(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("RST_TIMEZONE", "UTC")
    doc = {"@timestamp": "2026-10-09T18:41:00Z"}
    assert investigate.localize_times(doc) == doc


# ── audit 2026-11-06 ─────────────────────────────────────────────────────────

@pytest.mark.parametrize("src", ["23:59:60Z 登录", "2026-02-30T10:00Z 登录", "2026-13-01T10:00:00Z x"])
def test_impossible_times_are_left_alone_not_fatal(monkeypatch: pytest.MonkeyPatch, src: str):
    """A ValueError here turned a finished verdict into "degraded"."""
    monkeypatch.setenv("RST_TIMEZONE", "+08:00")
    assert investigate._localize_utc(src) == src
    out = investigate._normalize({"summary": src, "severity": "critical"}, 0)
    assert out["summary"] == src and out["severity"] == "critical"


def test_zone_that_is_utc_only_in_winter_is_still_converted(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("RST_TIMEZONE", "Europe/London")
    assert investigate._localize_utc("2026-07-01T12:00:00Z x") == "2026-07-01 13:00:00 x"
    assert investigate.localize_times({"t": "2026-07-01T12:00:00Z"}) == {"t": "2026-07-01T13:00:00+01:00"}
    assert "本部署时区为 Europe/London" in prompts.build_investigate_prompt(_ALERT, [], "idx")


def test_dateless_time_uses_its_dated_neighbours_offset(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("RST_TIMEZONE", "America/New_York")
    assert (investigate._localize_utc("at 2026-07-01T12:00:00Z and 12:00Z")
            == "at 2026-07-01 08:00:00 and 08:00")


def test_unreadable_zone_gets_no_converted_promise(monkeypatch: pytest.MonkeyPatch):
    """`Asia/Shangai` falls back to UTC in the rewrite, so the prompt must not
    tell the model the evidence was converted."""
    monkeypatch.setenv("RST_TIMEZONE", "Asia/Shangai")
    assert investigate.localize_times({"t": "2026-07-01T12:00:00Z"}) == {"t": "2026-07-01T12:00:00Z"}
    assert "本部署时区为" not in prompts.build_investigate_prompt(_ALERT, [], "idx")

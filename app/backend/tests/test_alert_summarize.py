# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""AI summary gating + masked payload (no live LLM)."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from backend.alerts import summarize  # noqa: E402


def test_enabled_by_default(monkeypatch):
    monkeypatch.delenv("RST_ALERT_SUMMARY", raising=False)
    assert summarize._enabled() is True


def test_disabled_by_env(monkeypatch):
    for v in ("0", "false", "no", "off"):
        monkeypatch.setenv("RST_ALERT_SUMMARY", v)
        assert summarize._enabled() is False


def test_min_severity_floor(monkeypatch):
    monkeypatch.setenv("RST_ALERT_SUMMARY_MIN_SEVERITY", "high")
    assert summarize._min_severity_ok("critical") is True
    assert summarize._min_severity_ok("high") is True
    assert summarize._min_severity_ok("medium") is False
    assert summarize._min_severity_ok("info") is False


def test_min_severity_default_all(monkeypatch):
    monkeypatch.delenv("RST_ALERT_SUMMARY_MIN_SEVERITY", raising=False)
    assert summarize._min_severity_ok("info") is True


def test_payload_masks_ip_in_cloud(monkeypatch):
    monkeypatch.setenv("RST_MASKING_MODE", "cloud")
    alert = {"rule_name": "brute force", "severity": "high",
             "subject_field": "source.ip", "subject_value": "45.9.148.22",
             "raw": {"source.ip": "45.9.148.22", "message": "many fails"}}
    p = summarize._payload(alert)
    # the masked payload must not carry the raw last octet to the LLM
    assert "45.9.148.22" not in str(p)
    assert p["rule_name"] == "brute force"


def test_payload_passthrough_airgapped(monkeypatch):
    monkeypatch.setenv("RST_MASKING_MODE", "airgapped")
    alert = {"rule_name": "x", "severity": "high", "subject_field": "user.name",
             "subject_value": "alice", "raw": {"user.name": "alice"}}
    p = summarize._payload(alert)
    assert "alice" in str(p)


def test_thinking_models_get_room_and_an_empty_summary_is_logged(monkeypatch, caplog):
    """关不掉推理的模型先花 token 思考：额度太小正文就是空的，而且以前没有任何日志。"""
    import asyncio
    from types import SimpleNamespace

    seen = {}

    class _Router:
        content = ""

        async def chat_completion(self, **kw):
            seen.update(kw)
            choice = SimpleNamespace(message=SimpleNamespace(content=self.content), finish_reason="length")
            return SimpleNamespace(choices=[choice]), None

    router = _Router()
    monkeypatch.setattr(summarize, "get_router", lambda: router)
    alert = {"rule_name": "x", "severity": "high"}

    with caplog.at_level("WARNING", logger="rst.alerts.summarize"):
        assert asyncio.run(summarize.summarize(alert)) == ""
    assert seen["max_tokens"] >= 4096
    assert "alert_summary_empty" in caplog.text

    # 思考占掉大半额度、正文只剩半句时也要留日志。
    router.content = "互联网"
    with caplog.at_level("WARNING", logger="rst.alerts.summarize"):
        assert asyncio.run(summarize.summarize(alert)) == "互联网"
    assert "alert_summary_truncated" in caplog.text

    # 英文一句话超过 80 个字符也不截断。
    router.content = "Repeated failed SSH logins against web-prod-01 from one external address suggest a brute force."
    assert asyncio.run(summarize.summarize(alert)) == router.content

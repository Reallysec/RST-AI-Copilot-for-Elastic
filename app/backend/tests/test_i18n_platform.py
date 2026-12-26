# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""Platform check-up and its fallback reading follow the analyst's UI language."""
import asyncio
import contextvars

from elasticsearch import ConnectionError as ESConnectionError

from backend import output_lang
from backend.platform_ops import checks, interpret, probe


def _run_in(lang, fn):
    def run():
        output_lang.set_for_request(lang)
        return fn()

    return contextvars.Context().run(run)


def _health_down(monkeypatch):
    async def cluster_health():
        return None, "timeout"

    monkeypatch.setattr(probe, "cluster_health", cluster_health)


def test_cluster_health_down_en(monkeypatch):
    _health_down(monkeypatch)
    r = _run_in("en", lambda: asyncio.run(checks.check_cluster_health()))
    assert r["title"] == "Cluster health"
    assert r["summary"] == "Could not check: timeout"


def test_cluster_health_down_zh(monkeypatch):
    _health_down(monkeypatch)
    r = _run_in("zh", lambda: asyncio.run(checks.check_cluster_health()))
    assert r["title"] == "集群健康状态"
    assert r["summary"] == "无法检查：timeout"


def test_crashed_check_title_and_reason_follow_language():
    async def boom():
        raise RuntimeError("x")

    en = _run_in("en", lambda: asyncio.run(checks._safe_run("check_ilm_errors", boom())))
    assert en["title"] == "ILM lifecycle errors"
    assert en["summary"] == "Could not check: internal error: x"
    zh = _run_in("zh", lambda: asyncio.run(checks._safe_run("check_ilm_errors", boom())))
    assert zh["summary"] == "无法检查：内部错误：x"


def test_probe_error_follows_language():
    err = ESConnectionError("down")
    assert _run_in("en", lambda: probe._friendly_error(err)) == "Cannot connect to Elasticsearch"
    assert _run_in("zh", lambda: probe._friendly_error(err)) == "无法连接 Elasticsearch"


def test_interpret_healthy_and_fallback_en():
    healthy = _run_in("en", lambda: asyncio.run(interpret.interpret({"checks": [{"verdict": "ok"}]})))
    assert healthy["conclusion"] == "Every check passed; nothing needs attention."

    fb = _run_in("en", lambda: interpret._fallback([{"verdict": "fail", "title": "x"}]))
    assert fb["conclusion"].startswith("1 failing, 0 to watch")
    assert fb["actions"][0]["how"] == "Verify against the check details above."

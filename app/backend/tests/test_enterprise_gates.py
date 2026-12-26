# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""Enterprise-only feature gates (license_state.ENTERPRISE_FEATURES): what an
install without the license, or without ``ee/``, gets. What each feature does
once entitled is tested in tests/ee/.

  * agentic_investigation — multi-round investigation; falls back to single-pass
  * incident_report   — /api/report/incident
  * scheduled_reports — ee/report_scheduler
  * audit_forwarding  — external SIEM sinks (syslog / webhook) in ee/audit_sinks
  * sso_oidc          — forward-auth SSO in ee/sso
  * llm_failover      — multi-provider automatic fallback in ee/llm_failover
  * offline_issuance  — air-gapped offline activation in ee/licensing

The runtime gates use ``premium_entitled`` — an install without a license
is gated; the trial carries every Enterprise feature. offline_issuance reads the verified token payload directly,
because the licence isn't loaded yet at activation time.
"""
from __future__ import annotations

import asyncio
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

_APP = Path(__file__).resolve().parent.parent.parent  # .../app
if str(_APP) not in sys.path:
    sys.path.insert(0, str(_APP))

from backend import audit, auth, feature_unlock, license_state, session_auth  # noqa: E402

# Taken before conftest's autouse fixture patches it.
_REAL_PREMIUM_ENTITLED = license_state.premium_entitled
_REAL_SESSION_VALID = auth.session_valid
_REAL_SESSION_IDENTITY = auth.session_identity


# ───────────────────────── investigation / reports ─────────────────────────


@pytest.fixture
def client(monkeypatch):
    from fastapi.testclient import TestClient

    from backend import analysis_store, main

    async def _noop(*_a, **_k):
        return None

    async def _single(*_a, **_k):
        return {"alert_type": "T", "severity": "low", "summary": "single"}

    monkeypatch.delenv("RST_AGENTIC_INVESTIGATE", raising=False)
    monkeypatch.setattr(main, "_check_index", lambda *a, **k: None)
    monkeypatch.setattr(analysis_store, "record", _noop)
    monkeypatch.setattr(main, "investigate_alert", _single)
    # No context manager: these routes don't need the lifespan.
    return TestClient(main.app)


_INVESTIGATE = {"alert": {"foo": "bar"}, "index": "logs-*"}


@pytest.mark.parametrize("path", ["/api/investigate-alert", "/api/investigate-alert/stream"])
def test_unentitled_investigation_is_single_pass(client, monkeypatch, path):
    """Not an error: the free single-pass investigation answers. The entitled
    half is in tests/ee/test_agentic_investigate.py."""
    monkeypatch.setattr(license_state, "premium_entitled", lambda _f: False)
    r = client.post(path, json=_INVESTIGATE)
    assert r.status_code == 200
    assert '"summary":"single"' in r.text.replace(": ", ":")


_INCIDENT = {"index": "logs-*", "investigation": {"alert_type": "T"}}


def test_incident_report_needs_the_entitlement(client, monkeypatch):
    # The entitled half is in tests/ee/test_incident_report.py.
    monkeypatch.setattr(license_state, "premium_entitled", lambda _f: False)
    r = client.post("/api/report/incident", json=_INCIDENT)
    assert (r.status_code, r.json()["code"]) == (403, "incident_report_needs_enterprise")


def test_the_open_source_build_has_no_enterprise_feature(client, monkeypatch):
    """No ee/ directory: same answer as unlicensed, even with a valid license."""
    monkeypatch.setattr(feature_unlock, "EE_INSTALLED", False)
    assert feature_unlock.load_ee("incident_report") is None
    r = client.post("/api/report/incident", json=_INCIDENT)
    assert (r.status_code, r.json()["code"]) == (403, "incident_report_needs_enterprise")

    assert not any(_REAL_PREMIUM_ENTITLED(f) for f in license_state.ENTERPRISE_FEATURES)

    r = client.post("/api/investigate-alert", json=_INVESTIGATE)
    assert r.json()["summary"] == "single"


def test_the_report_archive_stays_readable_without_ee(client, monkeypatch):
    """A lapsed or community install still opens the reports it already has."""
    from backend import owned_indices, reports

    seen = {}

    class _ES:
        async def search(self, index, body):
            seen.update(index=index, body=body)
            return SimpleNamespace(body={"hits": {"hits": [{"_source": {"period": "daily"}}]}})

    monkeypatch.setattr(feature_unlock, "EE_INSTALLED", False)
    monkeypatch.setenv("RST_REPORT_INDEX", "my-reports")
    monkeypatch.setattr(reports, "get_es", _ES)
    r = client.get("/api/reports/history?period=daily")
    assert (r.status_code, r.json()) == (200, {"reports": [{"period": "daily"}]})
    assert seen["index"] == "my-reports"
    assert {"term": {"status": "pending"}} in seen["body"]["query"]["bool"]["must_not"]
    # Still the gateway's own index: hidden from queries in either build.
    assert "my-reports" in owned_indices.owned_index_names()


def test_the_gateway_starts_without_ee_and_says_the_schedule_is_ignored(monkeypatch, caplog):
    from fastapi.testclient import TestClient

    from backend import main

    monkeypatch.setattr(feature_unlock, "EE_INSTALLED", False)
    monkeypatch.setenv("RST_REPORT_SCHEDULE", "daily")
    with TestClient(main.app) as c:
        assert c.get("/healthz").status_code == 200
    assert "RST_REPORT_SCHEDULE is set" in caplog.text


def test_audit_forwarding_is_ignored_without_ee(monkeypatch):
    monkeypatch.setattr(feature_unlock, "EE_INSTALLED", False)
    monkeypatch.setattr(audit, "_sinks", None)
    monkeypatch.setenv("RST_AUDIT_WEBHOOK_URL", "https://siem.corp.example/in")
    assert audit._get_sinks() == []


def test_sso_settings_without_ee_mean_password_login(monkeypatch, caplog):
    """The open source build with an SSO .env: identity headers are nobody's word,
    and the local administrator still gets in."""
    from fastapi.testclient import TestClient

    from backend import main

    monkeypatch.setattr(feature_unlock, "EE_INSTALLED", False)
    # conftest pretends every request is signed in; this is about the real gate.
    monkeypatch.setattr(auth, "session_valid", _REAL_SESSION_VALID)
    monkeypatch.setattr(auth, "session_identity", _REAL_SESSION_IDENTITY)
    for k, v in {
        "RST_SSO_ENABLED": "true", "RST_SSO_ENFORCE": "true",
        "RST_GATEWAY_SHARED_SECRET": "s3cret", "RST_RBAC_ADMIN_GROUPS": "soc-admins",
        "RST_TRUSTED_USER_HEADER": "x-remote-user", "RST_USER_DB_URL": "",
        "RST_ADMIN_PASSWORD_HASH": session_auth.hash_password("local-pass-1"),
    }.items():
        monkeypatch.setenv(k, v)
    auth.log_posture()
    assert "sso_not_included" in caplog.text
    assert auth.sso_enabled() is False

    c = TestClient(main.app, headers={"X-RST-Gateway-Token": "s3cret"})
    spoof = {"X-Forwarded-Email": "a@example.com", "X-Forwarded-Groups": "soc-admins",
             "X-Remote-User": "admin"}
    r = c.get("/api/settings", headers=spoof)
    assert (r.status_code, r.json()["code"]) == (401, "login_required")
    me = c.get("/api/me", headers=spoof).json()
    assert me["authenticated"] is False and me["is_admin"] is False
    r = c.post("/api/auth/login", json={"username": "admin", "password": "local-pass-1"})
    assert r.status_code == 200
    assert c.get("/api/me").json()["is_admin"] is True


def test_no_feishu_login_without_ee(client, monkeypatch):
    monkeypatch.setattr(feature_unlock, "EE_INSTALLED", False)
    assert client.get("/api/auth/feishu/config").json() == {"enabled": False}


def test_the_core_never_imports_ee_directly():
    """Only feature_unlock.load_ee may reach it, or the open source build breaks."""
    import ast
    from pathlib import Path

    backend = Path(feature_unlock.__file__).parent
    bad = []
    for p in backend.rglob("*.py"):
        if {"ee", "tests"} & set(p.relative_to(backend).parts):
            continue
        for n in ast.walk(ast.parse(p.read_text(encoding="utf-8"))):
            names = ([a.name for a in n.names] if isinstance(n, ast.Import)
                     else [n.module or "", *(a.name for a in n.names)] if isinstance(n, ast.ImportFrom)
                     else [])
            if any("ee" in name.split(".") for name in names):
                bad.append(f"{p.name}:{n.lineno}")
    assert not bad, bad


# ───────────── the engines are free: no license still loads them ─────────────

@pytest.mark.parametrize("feature", [
    "alert_triage", "alert_investigation", "platform_ops_copilot", "detection_rule_copilot",
])
def test_every_engine_loads_without_a_license(monkeypatch, feature):
    """原专业版的四个引擎并入开源版：没有许可（未激活）也照常加载。"""
    monkeypatch.setattr(license_state, "premium_entitled", lambda _f: False)
    assert feature_unlock.load_premium(feature)


def test_the_core_has_no_license_without_ee(monkeypatch, caplog):
    """Every edition question has an answer, the loop only checks for updates,
    and there is nothing to activate."""
    import logging

    from fastapi.testclient import TestClient

    from backend import heartbeat, main

    monkeypatch.setattr(feature_unlock, "EE_INSTALLED", False)
    asyncio.run(license_state.initial_load())
    assert license_state.edition() == "community"
    assert license_state.get_state()["status"] == license_state.STATUS_UNACTIVATED
    assert license_state.get_license_id() is None
    assert license_state.is_offline() is False  # so the update check still runs
    license_state.report_release_verify_failed("forged")  # reports to nobody

    checked = []

    async def _check(**_kw):
        checked.append(1)

    monkeypatch.setattr(license_state, "check_for_update", _check)
    with caplog.at_level(logging.INFO, logger="rst.heartbeat"):
        assert asyncio.run(heartbeat.heartbeat_once()) is False
    assert checked == [1]
    assert not [r for r in caplog.records if r.levelno >= logging.WARNING]
    monkeypatch.setattr(license_state, "premium_entitled", _REAL_PREMIUM_ENTITLED)
    body = TestClient(main.app).get("/api/license/status").json()
    assert body["can_activate"] is False
    assert not any(body["entitled"].values())


def test_enterprise_modules_ask_ee_not_the_core():
    """The core is open source: a check that goes through license_state could be
    edited away while the compiled ee/ kept working."""
    from pathlib import Path

    ee = Path(feature_unlock.__file__).parent / "ee"
    bad = [p.name for p in ee.glob("*.py")
           if "license_state.premium_entitled" in p.read_text(encoding="utf-8")]
    assert not bad, bad

# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""Regression tests for the 2026-09-23 audit fixes.

HIGH  /api/settings/es/test — admin-only + stored ES creds never sent to a host
      other than the configured cluster (credential-exfil + SSRF).
L1    string-valued phone fields are hard-redacted in cloud AND private.
M1 and M2 are about the license: tests/ee/test_licensing.py.
"""
from __future__ import annotations

import sys
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock

_APP = Path(__file__).resolve().parent.parent.parent  # .../app
if str(_APP) not in sys.path:
    sys.path.insert(0, str(_APP))

from backend import field_masking, main  # noqa: E402


# ───────────────────── HIGH: es/test credential host-binding ─────────────────────


def test_same_host_helper():
    same = main._es_test_same_host
    assert same(None, "http://es.corp:9200") is True          # re-test configured
    assert same("", "http://es.corp:9200") is True
    assert same("http://es.corp:9200", "http://es.corp:9200") is True
    assert same("http://ES.CORP:9200", "http://es.corp:9200") is True  # host casefold
    assert same("http://attacker:9200", "http://es.corp:9200") is False
    assert same("http://es.corp:9201", "http://es.corp:9200") is False  # port differs
    assert same("https://es.corp:9200", "http://es.corp:9200") is False  # scheme differs


def _fake_es_client(capture: dict):
    def _build(**kwargs):
        capture.update(kwargs)
        c = MagicMock()
        c.info = AsyncMock(return_value=MagicMock(body={"cluster_name": "x", "version": {"number": "8"}}))
        c.indices.get = AsyncMock(return_value={})
        c.close = AsyncMock()
        return c
    return _build


def test_es_test_withholds_stored_creds_from_foreign_host(monkeypatch):
    monkeypatch.setenv("ES_URL", "http://es.corp:9200")
    monkeypatch.setenv("ES_USER", "elastic")
    monkeypatch.setenv("ES_PASSWORD", "s3cret")
    cap: dict = {}
    monkeypatch.setattr(main, "build_es_client", _fake_es_client(cap))
    # demo mode (no shared secret / admin token / password) → require_admin passes
    from fastapi.testclient import TestClient
    r = TestClient(main.app).post("/api/settings/es/test", json={"url": "http://attacker:9200"})
    assert r.status_code == 200
    # The exfil vector: stored creds must NOT be forwarded to the attacker host.
    assert cap["user"] == "" and cap["password"] == ""


def test_es_test_reuses_stored_creds_for_configured_host(monkeypatch):
    monkeypatch.setenv("ES_URL", "http://es.corp:9200")
    monkeypatch.setenv("ES_USER", "elastic")
    monkeypatch.setenv("ES_PASSWORD", "s3cret")
    cap: dict = {}
    monkeypatch.setattr(main, "build_es_client", _fake_es_client(cap))
    from fastapi.testclient import TestClient
    r = TestClient(main.app).post("/api/settings/es/test", json={"url": "http://es.corp:9200"})
    assert r.status_code == 200
    # Same host → omitted creds fall back to the stored ones (None lets
    # build_es_client read ES_USER/ES_PASSWORD from env).
    assert cap["user"] is None and cap["password"] is None


# The route now calls require_admin(request) at its top (verified by reading
# main.py and by /api/settings/es/test no longer being in auth._READ_ONLY_POST_PATHS);
# require_admin's own role/token/SSO branches are covered by test_roles_and_users.


# ───────────────────── M2: premium_entitled fail-closed ─────────────────────

# Captured at import, before conftest's autouse fixture stubs it out.
# ───────────────────── L1: phone hard-redact ─────────────────────


def test_phone_hard_redacted_cloud_and_private():
    assert field_masking._mask_phone("13800138000", field_masking.MODE_CLOUD) == "[PHONE_REDACTED]"
    assert field_masking._mask_phone("13800138000", field_masking.MODE_PRIVATE) == "[PHONE_REDACTED]"
    # airgapped keeps raw (no external exposure on-box)
    assert field_masking._mask_phone("13800138000", field_masking.MODE_AIRGAPPED) == "13800138000"

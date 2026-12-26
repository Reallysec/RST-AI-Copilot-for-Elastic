# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""Findings from the 2026-09-30 smoke against a secured ES / Kibana 9.5.

- ES_API_KEY authenticates the gateway, and the settings "test connection"
  route never forwards the stored key to a host other than the configured one.
- A configured CA on a plain-http URL used to raise ValueError (a 500).
- A private-CA Kibana failed every data-view lookup; its CA is now trusted
  in addition to the public bundle.
- System data streams are skipped by the platform checkup probes.
"""
from __future__ import annotations

import ssl
import sys
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock

import certifi
import pytest

_APP = Path(__file__).resolve().parent.parent.parent
if str(_APP) not in sys.path:
    sys.path.insert(0, str(_APP))

from backend import es_client, kibana_link, main  # noqa: E402
from backend.platform_ops import probe  # noqa: E402


@pytest.fixture(autouse=True)
def _clean_env(monkeypatch):
    for k in ("ES_URL", "ES_USER", "ES_PASSWORD", "ES_API_KEY", "RST_ES_CA_CERT",
              "RST_KIBANA_CA_CERT", "RST_ES_VERIFY_CERTS"):
        monkeypatch.delenv(k, raising=False)


def _capture_client(monkeypatch) -> dict:
    cap: dict = {}
    monkeypatch.setattr(es_client, "AsyncElasticsearch", lambda **kw: cap.update(kw) or MagicMock())
    return cap


def test_api_key_wins_over_basic_auth(monkeypatch):
    monkeypatch.setenv("ES_USER", "elastic")
    monkeypatch.setenv("ES_PASSWORD", "pw")
    monkeypatch.setenv("ES_API_KEY", "k3y")
    cap = _capture_client(monkeypatch)
    es_client.build_client(url="https://es.corp:9200")
    assert cap["api_key"] == "k3y" and "basic_auth" not in cap


def test_blank_api_key_argument_disables_the_env_key(monkeypatch):
    monkeypatch.setenv("ES_API_KEY", "k3y")
    cap = _capture_client(monkeypatch)
    es_client.build_client(url="https://es.corp:9200", user="u", password="p", api_key="")
    assert "api_key" not in cap and cap["basic_auth"] == ("u", "p")


def test_ca_is_ignored_for_plain_http():
    # Real client: this used to raise "TLS options require scheme to be 'https'".
    es_client.build_client(url="http://es.corp:9200", ca_cert=certifi.where())


def test_ca_applies_to_https(monkeypatch):
    cap = _capture_client(monkeypatch)
    es_client.build_client(url="https://es.corp:9200", ca_cert="/certs/ca.pem")
    assert cap["ca_certs"] == "/certs/ca.pem" and cap["verify_certs"] is True


def _fake_es_client(capture: dict):
    def _build(**kwargs):
        capture.update(kwargs)
        c = MagicMock()
        c.info = AsyncMock(return_value=MagicMock(body={"cluster_name": "x", "version": {"number": "9"}}))
        c.indices.get = AsyncMock(return_value={})
        c.close = AsyncMock()
        return c
    return _build


@pytest.mark.parametrize("body,expected", [
    ({"url": "http://attacker:9200"}, ""),                   # foreign host: never the stored key
    ({"url": "http://es.corp:9200"}, None),                  # configured host: env key applies
    ({"url": "http://es.corp:9200", "user": "other"}, ""),   # typed user: test those creds
    # The settings form sends `auth`: the probe dials with exactly that method.
    ({"url": "http://es.corp:9200", "auth": "basic"}, ""),
    ({"url": "http://es.corp:9200", "auth": "api_key"}, None),
    ({"url": "http://es.corp:9200", "auth": "api_key", "api_key": "<set · 3 chars>"}, None),
    ({"url": "http://es.corp:9200", "auth": "api_key", "api_key": "typed"}, "typed"),
    ({"url": "http://attacker:9200", "auth": "api_key"}, ""),
    ({"url": "http://attacker:9200", "auth": "api_key", "api_key": "typed"}, "typed"),
])
def test_es_test_api_key_host_binding(monkeypatch, body, expected):
    monkeypatch.setenv("ES_URL", "http://es.corp:9200")
    monkeypatch.setenv("ES_API_KEY", "k3y")
    cap: dict = {}
    monkeypatch.setattr(main, "build_es_client", _fake_es_client(cap))
    from fastapi.testclient import TestClient
    r = TestClient(main.app).post("/api/settings/es/test", json=body)
    assert r.status_code == 200
    assert cap["api_key"] == expected
    if body.get("auth") == "api_key":
        assert cap["user"] == "" and cap["password"] == ""


def test_kibana_verify_defaults_to_public_bundle():
    assert kibana_link._kibana_verify() is True


@pytest.mark.parametrize("var", ["RST_KIBANA_CA_CERT", "RST_ES_CA_CERT"])
def test_kibana_verify_adds_private_ca(monkeypatch, var):
    monkeypatch.setenv(var, certifi.where())
    assert isinstance(kibana_link._kibana_verify(), ssl.SSLContext)


def test_probe_skips_system_data_streams(monkeypatch):
    es = MagicMock()
    es.indices.get_data_stream = AsyncMock(return_value={"data_streams": [
        {"name": "logs-app-default"},
        {"name": ".kibana_change_history", "system": True},
    ]})
    monkeypatch.setattr(probe, "get_es", lambda: es)
    import asyncio
    streams, err = asyncio.run(probe.data_streams())
    assert err is None and [s["name"] for s in streams] == ["logs-app-default"]

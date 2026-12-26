# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""2026-11-22 UI 审计 · 系统设置族的后端部分。

- L-36：ES 连接测试失败时返回体带 code / params，英文界面才能按码出英文文案。
- M-24：关掉向量功能不需要先连得上端点（端点挂了正是最想关它的时候）。
- M-22（自己降级）在 test_roles_and_users.py，和停用 / 删除自己放在一起。
"""
from __future__ import annotations

import sys
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock

import pytest
from elasticsearch import ConnectionError as ESConnectionError

_APP = Path(__file__).resolve().parent.parent.parent
if str(_APP) not in sys.path:
    sys.path.insert(0, str(_APP))

from backend import embeddings, main  # noqa: E402


@pytest.fixture
def client():
    from fastapi.testclient import TestClient
    return TestClient(main.app)


def test_es_test_failure_carries_error_code(client, monkeypatch):
    monkeypatch.setenv("ES_URL", "http://es.corp:9200")

    def _build(**_kw):
        c = MagicMock()
        c.info = AsyncMock(side_effect=ESConnectionError("boom"))
        c.close = AsyncMock()
        return c

    monkeypatch.setattr(main, "build_es_client", _build)
    body = client.post("/api/settings/es/test", json={"url": "http://es.corp:9200"}).json()
    assert body["ok"] is False
    assert isinstance(body.get("code"), str) and body["code"]
    assert "params" in body


def test_disabling_embedding_does_not_probe(client, monkeypatch):
    saved: dict = {}
    monkeypatch.setattr(embeddings, "load_embedding_config", lambda: {
        "model": "bge-m3", "base_url": "http://emb:11434/v1", "api_key": "", "dims": 1024, "enabled": True,
    })
    monkeypatch.setattr(embeddings, "save_embedding_config", lambda cfg: saved.update(cfg))
    monkeypatch.setattr(embeddings, "reset", lambda: None)
    probe = AsyncMock(side_effect=RuntimeError("endpoint down"))
    monkeypatch.setattr(embeddings, "probe_embedding", probe)

    r = client.post("/api/embedding/save", json={
        "model": "bge-m3", "base_url": "http://emb:11434/v1", "enabled": False,
    })
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "disabled"
    assert saved["enabled"] is False and saved["dims"] == 1024
    probe.assert_not_called()


def test_enabling_embedding_still_probes(client, monkeypatch):
    monkeypatch.setattr(embeddings, "load_embedding_config", lambda: None)
    monkeypatch.setattr(embeddings, "save_embedding_config", lambda cfg: None)
    monkeypatch.setattr(embeddings, "probe_embedding", AsyncMock(side_effect=RuntimeError("endpoint down")))
    r = client.post("/api/embedding/save", json={"model": "bge-m3", "enabled": True})
    assert r.status_code == 400
    assert r.json()["code"] == "connection_test_failed"

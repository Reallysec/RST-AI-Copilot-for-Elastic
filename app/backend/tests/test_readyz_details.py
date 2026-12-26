# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""/readyz 免鉴权：外面只拿到状态，登录的人和带管理员令牌的运维才看得到详情。"""
import sys
from pathlib import Path

_APP = Path(__file__).resolve().parent.parent.parent  # .../app
if str(_APP) not in sys.path:
    sys.path.insert(0, str(_APP))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from backend import main, preflight  # noqa: E402

TOKEN = "t" * 32


@pytest.fixture
def client(monkeypatch):
    async def _up():
        return True

    async def _noop():
        return None

    monkeypatch.setenv("RST_ADMIN_TOKEN", TOKEN)
    monkeypatch.setattr(main, "ping", _up)
    monkeypatch.setattr(preflight, "recheck_es_write", _noop)
    monkeypatch.setitem(preflight._results, "es_write", "denied")
    return TestClient(main.app)


@pytest.mark.parametrize("headers", [
    {},
    {"X-RST-Admin-Token": "wrong"},
    # Caddyfile.sso 让这个路径绕过 oauth2-proxy，身份头是伪造的。
    {"X-Forwarded-User": "admin", "X-Forwarded-Groups": "rst-admins"},
])
def test_outsiders_get_only_the_state(client, headers):
    r = client.get("/readyz", headers=headers)
    assert r.status_code == 200
    assert set(r.json()) == {"status", "es_configured"}


def test_admin_token_gets_the_checks(client):
    body = client.get("/readyz", headers={"X-RST-Admin-Token": TOKEN}).json()
    assert body["es"] == "ok" and body["es_write"] == "denied"


def test_admin_token_gets_the_es_error(client, monkeypatch):
    async def _down():
        raise RuntimeError("cannot reach es.internal")

    monkeypatch.setattr(main, "ping", _down)
    assert "es.internal" not in client.get("/readyz").text
    r = client.get("/readyz", headers={"X-RST-Admin-Token": TOKEN})
    assert r.status_code == 503 and "es.internal" in r.text

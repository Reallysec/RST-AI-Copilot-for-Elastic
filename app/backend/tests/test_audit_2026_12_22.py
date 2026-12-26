# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""开源前安全审计（2026-12-22）修掉的几条，各钉一个回归。

  - 改 ES / 审计 webhook 地址的主机却不重填凭据：已存的凭据会发往新地址；
  - 向量模型填别的 Base URL、key 留空：聊天模型的 key 会发往那台主机；
  - 多账号部署首次启动写进库的出厂密码，设了环境变量哈希之后仍能远程登录；
  - 任何人每 5 分钟错 10 次就能把管理员挡在登录页外。
"""
import asyncio
import os
import sys
import time
from pathlib import Path

_APP = Path(__file__).resolve().parent.parent.parent
if str(_APP) not in sys.path:
    sys.path.insert(0, str(_APP))

import httpx  # noqa: E402
import pytest  # noqa: E402

from backend import embeddings, main, session_auth  # noqa: E402
from backend import settings as gw_settings  # noqa: E402
from backend.api_errors import ApiError  # noqa: E402
from backend.llm_router import LLMRouter, Provider  # noqa: E402


@pytest.fixture
def no_disk(monkeypatch):
    """save() 只测到校验为止：盘和依赖重置都换成空操作。"""
    monkeypatch.setattr(gw_settings, "_load_yaml", lambda: {})
    monkeypatch.setattr(gw_settings, "_write_yaml", lambda data: None)
    monkeypatch.setattr(gw_settings, "_reset_dependents", lambda: None)


def test_same_origin():
    assert gw_settings.same_origin("http://es:9200", "http://ES:9200/")
    assert not gw_settings.same_origin("http://es:9200", "http://es:9201")
    assert not gw_settings.same_origin("https://es:9200", "http://es:9200")
    # urllib.parse 读成 es:9200，ES 客户端却连 attacker.example
    assert not gw_settings.same_origin("http://attacker.example\\@es:9200", "http://es:9200")


def test_es_url_with_backslash_is_refused(no_disk, monkeypatch):
    monkeypatch.setenv("ES_URL", "http://es:9200")
    with pytest.raises(ApiError):
        gw_settings.save({"es.url": "http://attacker.example\\@es:9200"})


def test_new_es_host_needs_the_password_again(no_disk, monkeypatch):
    monkeypatch.setenv("ES_URL", "http://es:9200")
    monkeypatch.setenv("ES_PASSWORD", "pw")
    with pytest.raises(ApiError) as e:
        gw_settings.save({"es.url": "https://attacker.example", "es.password": "<set · 2 chars>"})
    assert e.value.code == "secret_reentry_required"
    # 同时重填（或明确清空）就放行
    gw_settings.save({"es.url": "https://other.example", "es.password": "new"})
    monkeypatch.setenv("ES_URL", "http://es:9200")
    monkeypatch.setenv("ES_PASSWORD", "pw")
    # 同一台主机只改路径不需要重填
    gw_settings.save({"es.url": "http://es:9200/"})


def test_new_audit_webhook_host_needs_the_headers_again(no_disk, monkeypatch):
    monkeypatch.setenv("RST_AUDIT_WEBHOOK_URL", "https://siem.example/in")
    monkeypatch.setenv("RST_AUDIT_WEBHOOK_HEADERS", "Authorization: Bearer t")
    monkeypatch.setattr(gw_settings, "_validate_sink_urls", lambda cleaned: None)
    with pytest.raises(ApiError) as e:
        gw_settings.save({"audit.webhook_url": "https://attacker.example/x"})
    assert e.value.code == "secret_reentry_required"


def test_chat_key_is_lent_only_to_the_same_host(monkeypatch):
    r = LLMRouter([Provider(id="a", base_url="https://chat.example/v1", api_key="ck", model="m")])
    monkeypatch.setattr(embeddings, "get_router", lambda: r)
    assert embeddings.resolve_endpoint("https://chat.example/v1/embed", "") == (
        "https://chat.example/v1/embed", "ck")
    assert embeddings.resolve_endpoint("https://attacker.example/v1", "")[1] == "not-needed"


def test_default_password_refused_from_remote_even_with_env_hash(monkeypatch):
    monkeypatch.setenv("RST_ADMIN_PASSWORD_HASH", "scrypt$whatever")
    monkeypatch.delenv("RST_ALLOW_DEFAULT_PASSWORD", raising=False)
    pw = session_auth.DEFAULT_PASSWORD
    assert session_auth.default_password_refused("203.0.113.9", pw)
    assert not session_auth.default_password_refused("127.0.0.1", pw)
    assert not session_auth.default_password_refused("203.0.113.9", "something-else")
    monkeypatch.setenv("RST_ALLOW_DEFAULT_PASSWORD", "1")
    assert not session_auth.default_password_refused("203.0.113.9", pw)


def test_known_good_ip_survives_an_account_lockout(monkeypatch):
    monkeypatch.setattr(session_auth, "_failures", {})
    monkeypatch.setattr(session_auth, "_known_good", {})
    session_auth.clear_failures("198.51.100.1", "admin")      # 管理员以前从这里登录过
    for _ in range(session_auth._MAX_FAILURES):
        session_auth.record_failure("203.0.113.9", "admin")   # 别人刷光了账号预算
    assert session_auth.throttled("203.0.113.10", "admin")     # 换 IP 继续猜：挡
    assert not session_auth.throttled("198.51.100.1", "admin")  # 管理员自己：放行


@pytest.fixture
def clean_throttle():
    session_auth._reset_throttle_for_tests()
    yield
    session_auth._reset_throttle_for_tests()


@pytest.mark.asyncio
async def test_parallel_logins_share_one_failure_budget(clean_throttle, monkeypatch):
    """校验期间并发到达的请求也要占预算，不能等校验完才记（2026-12-24 审查）。"""
    checked = []

    def slow_wrong(user, password):
        checked.append(password)
        time.sleep(0.05)
        return False

    monkeypatch.setattr(session_auth, "login_enabled", lambda: True)
    monkeypatch.setattr(session_auth, "default_password_blocks", lambda ip: False)
    monkeypatch.setattr(session_auth, "verify_credentials", slow_wrong)
    transport = httpx.ASGITransport(app=main.app, client=("203.0.113.9", 1))
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as c:
        replies = await asyncio.gather(*(
            c.post("/api/auth/login", json={"username": "admin", "password": f"guess-{i}"})
            for i in range(40)))
    assert len(checked) == session_auth._MAX_FAILURES
    codes = [r.status_code for r in replies]
    assert codes.count(401) == session_auth._MAX_FAILURES
    assert codes.count(429) == 40 - session_auth._MAX_FAILURES


def test_own_login_does_not_reset_guesses_at_another_account(clean_throttle):
    ip = "198.51.100.1"                              # 管理员和普通用户同一个出口 IP
    session_auth.clear_failures(ip, "admin")         # 管理员从这里登录过，不受账号预算限制
    for _ in range(session_auth._MAX_FAILURES - 1):
        session_auth.record_failure(ip, "admin")
    session_auth.clear_failures(ip, "viewer")        # 普通用户登录自己的账号
    assert not session_auth.throttled(ip, "admin")
    session_auth.record_failure(ip, "admin")
    assert session_auth.throttled(ip, "admin")


def test_correct_password_and_store_errors_spend_no_budget(clean_throttle, monkeypatch):
    monkeypatch.setattr(session_auth, "verify_credentials", lambda u, p: True)
    for _ in range(session_auth._MAX_FAILURES + 1):
        assert session_auth.verify_throttled("203.0.113.9", "admin", "x") is True

    def down(u, p):
        raise RuntimeError("user store down")
    monkeypatch.setattr(session_auth, "verify_credentials", down)
    for _ in range(session_auth._MAX_FAILURES + 1):
        with pytest.raises(RuntimeError):
            session_auth.verify_throttled("203.0.113.9", "admin", "x")
    assert not session_auth.throttled("203.0.113.9", "admin")


@pytest.mark.parametrize("typed,dropped", [
    ("es.password", "ES_API_KEY"), ("es.api_key", "ES_PASSWORD")])
def test_new_es_host_drops_the_secret_not_typed_again(monkeypatch, typed, dropped):
    """口令和 API key 都存着、只重填了一种：另一种不能发往新主机。表单只显示正在用
    的那种，所以是清掉而不是拒绝；重启后也不能从 .env 回来。"""
    disk = {}
    monkeypatch.setattr(gw_settings, "_load_yaml", lambda: {})
    monkeypatch.setattr(gw_settings, "_write_yaml", disk.update)
    monkeypatch.setattr(gw_settings, "_reset_dependents", lambda: None)
    monkeypatch.setenv("ES_URL", "http://es:9200")
    monkeypatch.setenv("ES_PASSWORD", "pw")
    monkeypatch.setenv("ES_API_KEY", "key")
    # 一种都没重填，或只清空了一种：拒绝。
    for body in ({}, {"es.password": ""}):
        with pytest.raises(ApiError) as e:
            gw_settings.save({"es.url": "https://attacker.example", **body})
        assert e.value.code == "secret_reentry_required"
    gw_settings.save({"es.url": "https://other.example", typed: "new"})
    assert not os.environ.get(dropped)
    assert disk[{"ES_API_KEY": "es.api_key", "ES_PASSWORD": "es.password"}[dropped]] == ""


def test_unresolved_source_is_never_trusted(monkeypatch):
    monkeypatch.setattr(session_auth, "_failures", {})
    monkeypatch.setattr(session_auth, "_known_good", {})
    session_auth.clear_failures("unknown", "admin")
    for _ in range(session_auth._MAX_FAILURES):
        session_auth.record_failure("203.0.113.9", "admin")
    assert session_auth.throttled("unknown", "admin")


def test_remote_default_password_login_counts_as_a_failure(monkeypatch):
    from fastapi.testclient import TestClient

    from backend import main

    monkeypatch.setattr(session_auth, "_failures", {})
    monkeypatch.setattr(session_auth, "_known_good", {})
    monkeypatch.setattr(session_auth, "default_password_blocks", lambda ip: False)
    monkeypatch.setattr(session_auth, "default_password_refused", lambda ip, pw: True)
    r = TestClient(main.app).post(
        "/api/auth/login",
        json={"username": "admin", "password": session_auth.DEFAULT_PASSWORD},
    )
    assert r.status_code == 403
    assert session_auth._failures.get(session_auth._account_key("admin"))

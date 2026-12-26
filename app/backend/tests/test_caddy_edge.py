# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""Caddy 边缘配置的两条部署坑（Zabbix 在真机上撞到，Elastic 同构）。

1. 主机 ~/.docker/config.json 配了 proxies 时，Docker 把 HTTP(S)_PROXY 注入每个
   容器；Caddy 转给 gateway:8000 也走代理，页面全部 502。Caddy 必须 NO_PROXY=*，
   SSO 栈的 oauth2-proxy 转给 gateway 同理；容器里 curl localhost 的健康检查
   也要 --noproxy '*'。
2. 用不在 CADDY_SITE_ADDRESS 里的域名或 IP 打开时，Caddy 回空的 200（空白页）
   或 TLS 握手失败。要有 fallback_sni 和一个 :443 兜底站点，回 421 并说明怎么加地址。
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest
import yaml

_ROOT = Path(__file__).resolve().parent.parent.parent.parent
COMPOSES = [_ROOT / "docker-compose.prod.yml", _ROOT / "docker-compose.sso.yml"]
CADDYFILES = [_ROOT / "Caddyfile", _ROOT / "Caddyfile.sso"]


def _env(service: dict) -> dict[str, str]:
    env = service.get("environment") or []
    if isinstance(env, dict):
        return {k: str(v) for k, v in env.items()}
    return dict(item.split("=", 1) for item in env if "=" in item)


@pytest.mark.parametrize("path", COMPOSES, ids=lambda p: p.name)
def test_caddy_never_uses_an_injected_proxy(path):
    caddy = yaml.safe_load(path.read_text(encoding="utf-8"))["services"]["caddy"]
    env = _env(caddy)
    assert env.get("NO_PROXY") == "*"
    assert env.get("no_proxy") == "*"


def test_in_container_curl_to_localhost_skips_the_proxy():
    """注入的代理也作用于健康检查和 docker exec 里的 curl：localhost 被发给代理，
    网关 / ES 一直 unhealthy，deploy.sh 等不到 healthy、在线更新判失败回滚。"""
    files = [
        _ROOT / "Dockerfile",
        *sorted(_ROOT.glob("docker-compose*.yml")),
        _ROOT / "app" / "docker-compose.yml",
        _ROOT / "deploy" / "rst-elk-upgrade.sh",
    ]
    calls = [
        (f"{p.relative_to(_ROOT)}:{n}", line)
        for p in files
        for n, line in enumerate(p.read_text(encoding="utf-8").splitlines(), 1)
        if not line.lstrip().startswith("#") and re.search(r"\bcurl\b.*\blocalhost\b", line)
    ]
    assert len(calls) >= 7, "in-container curl calls went missing; update the file list"
    missing = [where for where, line in calls if "--noproxy '*'" not in line]
    assert not missing, missing


def test_oauth2_proxy_reaches_the_gateway_directly():
    path = _ROOT / "docker-compose.sso.yml"
    svc = yaml.safe_load(path.read_text(encoding="utf-8"))["services"]["oauth2-proxy"]
    env = _env(svc)
    for key in ("NO_PROXY", "no_proxy"):
        assert "gateway" in env.get(key, "").split(","), key


@pytest.mark.parametrize("path", CADDYFILES, ids=lambda p: p.name)
def test_unlisted_address_gets_421_with_how_to_fix(path):
    text = path.read_text(encoding="utf-8")
    # 不在列表里的域名也要拿到证书，兜底站点才能回话，而不是 TLS 失败。
    assert re.search(r"^\s*fallback_sni \{\$CADDY_DEFAULT_SNI\}", text, re.M)
    block = re.search(r"^:443 \{\n(.*?)^\}", text, re.M | re.S)
    assert block, "missing the :443 catch-all site"
    body = block.group(1)
    assert "tls internal" in body
    assert re.search(r"TXT 421\s*$", body)
    assert "./deploy.sh --site" in body
    assert "CADDY_SITE_ADDRESS" in body
    # 兜底站点必须在真正的站点块之后，且不能吞掉它。
    assert text.index("{$CADDY_SITE_ADDRESS} {") < block.start()


def test_cookies_are_named_per_product():
    """cookie 按主机隔离、不按端口：同主机装两个 RST 产品时共用的名字会互相踢下线。"""
    from backend import session_auth

    assert session_auth.COOKIE_NAME == "rst_elastic_session"
    svc = yaml.safe_load((_ROOT / "docker-compose.sso.yml").read_text(encoding="utf-8"))["services"]["oauth2-proxy"]
    assert _env(svc).get("OAUTH2_PROXY_COOKIE_NAME") == "_rst_elastic_oauth2"

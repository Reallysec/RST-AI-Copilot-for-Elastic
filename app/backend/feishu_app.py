# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""飞书自建应用 —— 扫码登录、应用私信、卡片回调、云文档共用的那一个应用。

在这之前飞书只有两条路：群机器人 webhook（notify/feishu.py，只能往群里推）和
报告转云文档（notify/feishu_docs.py，凭据只认环境变量）。扫码登录、给个人发
私信、卡片按钮回写都要一个**自建应用**，于是把应用凭据收到这里：

  * 配置存在通知配置那份文档的 ``feishu_app`` 段里（同一套 CAS 写、同一把
    Fernet 钥匙），界面上能配、能测通，不用再改 .env 重启；
  * 环境变量 ``RST_FEISHU_APP_ID`` / ``RST_FEISHU_APP_SECRET`` 仍然认 —— 已经
    这么配了云文档的部署升级后照常工作；界面上存过一次就以界面为准。

    feishu_app = {
      app_id, app_secret_enc,
      domain: "feishu" | "lark",          # 国内飞书 / 海外 Lark，决定 API 主机
      login_enabled: bool,                # 登录页是否出现「飞书扫码登录」
      default_role: "viewer" | "analyst", # 首次扫码自动建号的角色
      allowed_tenants: [tenant_key...],   # 空 = 只认自建应用本身所在的租户（飞书侧已限制）
      verification_token_enc, encrypt_key_enc,   # 卡片回调验签
      updated_at,
    }

企业版功能（``sso_oidc``）：扫码登录和卡片回调都是身份集成，跟 OIDC 同档。
私信投递和云文档不在这道闸里 —— 它们是通知渠道，和群 webhook 同级。

⚠️ 真飞书 API 没法在单元测试里跑：请求的拼法有测试兜着，上线前必须拿客户
的自建应用实跑一次扫码登录、一条私信、一次卡片按钮。
"""

from __future__ import annotations

import asyncio
import logging
import os
import time
from datetime import datetime, timezone
from typing import Any

import httpx

from . import license_state as ls
from . import output_lang
from .api_errors import ApiError
from .notify import config as notify_config
from .notify import secret_box

logger = logging.getLogger("rst.feishu_app")

LOGIN_FEATURE = "sso_oidc"
DOMAINS = ("feishu", "lark")
JIT_ROLES = ("viewer", "analyst")
_TIMEOUT = 10.0

_HOSTS = {
    "feishu": {"open": "https://open.feishu.cn", "passport": "https://passport.feishu.cn"},
    "lark": {"open": "https://open.larksuite.com", "passport": "https://passport.larksuite.com"},
}


class FeishuAppError(RuntimeError):
    """飞书 Open API 某一步失败。消息给人看，`retryable` 给 outbox 用。"""

    def __init__(self, message: str, *, retryable: bool = False):
        super().__init__(message)
        self.retryable = retryable


# ───────────────────────────── 配置 ─────────────────────────────


def _env_creds() -> tuple[str, str]:
    return (
        (os.environ.get("RST_FEISHU_APP_ID") or "").strip(),
        (os.environ.get("RST_FEISHU_APP_SECRET") or "").strip(),
    )


async def get_raw() -> dict[str, Any]:
    """含明文密钥，只给服务端用。没存过就从环境变量兜底。"""
    cfg, _, _ = await notify_config._read_doc(strict=False)
    stored = dict(cfg.get("feishu_app") or {})
    env_id, env_secret = _env_creds()
    secret = secret_box.decrypt(stored.get("app_secret_enc", ""))
    app_id = (stored.get("app_id") or "").strip()
    source = "ui"
    if not app_id:
        app_id, secret, source = env_id, env_secret, ("env" if env_id else "")
    return {
        "app_id": app_id,
        "app_secret": secret,
        "source": source,
        "domain": stored.get("domain") if stored.get("domain") in DOMAINS else "feishu",
        "login_enabled": bool(stored.get("login_enabled")),
        "default_role": stored.get("default_role") if stored.get("default_role") in JIT_ROLES else "viewer",
        "allowed_tenants": [str(t) for t in (stored.get("allowed_tenants") or []) if str(t).strip()],
        "verification_token": secret_box.decrypt(stored.get("verification_token_enc", "")),
        "encrypt_key": secret_box.decrypt(stored.get("encrypt_key_enc", "")),
        "updated_at": stored.get("updated_at", ""),
        "_stored": stored,
    }


def redact(raw: dict[str, Any]) -> dict[str, Any]:
    """给界面的那份：密钥只回「设没设」。"""
    stored = raw.get("_stored") or {}
    return {
        "app_id": raw["app_id"],
        "source": raw["source"],
        "domain": raw["domain"],
        "login_enabled": raw["login_enabled"],
        "default_role": raw["default_role"],
        "allowed_tenants": raw["allowed_tenants"],
        "app_secret_set": bool(raw["app_secret"]),
        "app_secret_stale": secret_box.is_stale(stored.get("app_secret_enc", "")),
        "verification_token_set": bool(raw["verification_token"]),
        "encrypt_key_set": bool(raw["encrypt_key"]),
        "updated_at": raw["updated_at"],
        "login_entitled": ls.premium_entitled(LOGIN_FEATURE),
    }


def _keep_or_replace(new: Any, clear: bool, old_enc: str) -> str:
    """空 = 沿用已存的（界面读不到明文，改个开关不该要求重填密钥）。"""
    if isinstance(new, str) and new.strip():
        return secret_box.encrypt(new.strip())
    if clear:
        return ""
    return old_enc or ""


async def save(body: dict[str, Any]) -> dict[str, Any]:
    app_id = str(body.get("app_id") or "").strip()
    domain = str(body.get("domain") or "feishu").lower()
    if domain not in DOMAINS:
        raise ApiError("feishu_domain_invalid", value=domain)
    role = str(body.get("default_role") or "viewer").lower()
    if role not in JIT_ROLES:
        raise ApiError("feishu_default_role_invalid", value=role)
    tenants = body.get("allowed_tenants") or []
    if isinstance(tenants, str):
        tenants = [t for t in tenants.replace(",", " ").split() if t]
    tenants = sorted({str(t).strip() for t in tenants if str(t).strip()})

    cfg, seq, term = await notify_config._read_doc()
    old = dict(cfg.get("feishu_app") or {})
    if app_id and old.get("app_id") and app_id != old.get("app_id") and not str(body.get("app_secret") or "").strip():
        # 换了应用还沿用旧 secret = 拿 A 应用的密钥去换 B 应用的 token。必须重填。
        raise ApiError("secret_reentry_required")
    record = {
        "app_id": app_id,
        "app_secret_enc": _keep_or_replace(body.get("app_secret"), bool(body.get("clear_app_secret")),
                                           old.get("app_secret_enc", "")),
        "domain": domain,
        "login_enabled": bool(body.get("login_enabled")),
        "default_role": role,
        "allowed_tenants": tenants,
        "verification_token_enc": _keep_or_replace(body.get("verification_token"),
                                                   bool(body.get("clear_verification_token")),
                                                   old.get("verification_token_enc", "")),
        "encrypt_key_enc": _keep_or_replace(body.get("encrypt_key"), bool(body.get("clear_encrypt_key")),
                                            old.get("encrypt_key_enc", "")),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }
    if record["login_enabled"] and not (record["app_id"] and record["app_secret_enc"]):
        raise ApiError("feishu_app_not_configured")
    cfg["feishu_app"] = record
    await notify_config._write_doc(cfg, seq, term)
    _token_cache.clear()
    return redact(await get_raw())


# ───────────────────────────── Open API ─────────────────────────────


def hosts(domain: str) -> dict[str, str]:
    return _HOSTS.get(domain, _HOSTS["feishu"])


def body_ok(resp: httpx.Response, what: str) -> dict[str, Any]:
    """飞书大多 HTTP 200 + body.code 表示成败；非 0 当失败报出来。"""
    try:
        body = resp.json()
    except ValueError as e:
        raise FeishuAppError(output_lang.t(f"{what}：响应非 JSON (HTTP {resp.status_code})",
                                           f"{what}: non-JSON response (HTTP {resp.status_code})"),
                             retryable=resp.status_code >= 500) from e
    code = body.get("code")
    if resp.status_code != 200 or code not in (0, None):
        detail = f"{code} {body.get('msg') or resp.text[:200]}"
        # 99991400 = 频控；5xx = 飞书侧故障。其余（凭据错、缺权限、用户不可见）重试无用。
        retryable = resp.status_code >= 500 or resp.status_code == 429 or code in (99991400,)
        raise FeishuAppError(output_lang.t(f"{what}失败：{detail}", f"{what} failed: {detail}"),
                             retryable=retryable)
    return body


# tenant_access_token 有效期 2 小时；提前 5 分钟换。单 worker，进程内缓存就够。
_token_cache: dict[str, tuple[str, float]] = {}
_token_lock = asyncio.Lock()


async def tenant_token(app: dict[str, Any], client: httpx.AsyncClient) -> str:
    if not (app.get("app_id") and app.get("app_secret")):
        raise FeishuAppError(output_lang.t("未配置飞书自建应用（App ID / App Secret）",
                                           "No Feishu custom app configured (App ID / App Secret)"))
    key = f"{app['domain']}:{app['app_id']}:{app['app_secret'][-6:]}"
    async with _token_lock:
        hit = _token_cache.get(key)
        if hit and hit[1] > time.time():
            return hit[0]
        r = await client.post(
            f"{hosts(app['domain'])['open']}/open-apis/auth/v3/tenant_access_token/internal",
            json={"app_id": app["app_id"], "app_secret": app["app_secret"]},
        )
        body = body_ok(r, output_lang.t("获取 tenant_access_token", "Fetching tenant_access_token"))
        token = str(body.get("tenant_access_token") or "")
        if not token:
            raise FeishuAppError(output_lang.t("飞书未返回 tenant_access_token",
                                               "Feishu returned no tenant_access_token"))
        ttl = float(body.get("expire") or 7200)
        _token_cache[key] = (token, time.time() + max(60.0, ttl - 300))
        return token


async def test_connection() -> dict[str, Any]:
    """换一次 token，再读机器人信息 —— 能证明凭据对、应用开了机器人能力。"""
    app = await get_raw()
    async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
        try:
            token = await tenant_token(app, client)
        except FeishuAppError as e:
            return {"ok": False, "error": str(e)}
        r = await client.get(f"{hosts(app['domain'])['open']}/open-apis/bot/v3/info",
                             headers={"Authorization": f"Bearer {token}"})
        try:
            bot = body_ok(r, output_lang.t("读取机器人信息", "Reading bot info")).get("bot") or {}
        except FeishuAppError as e:
            # 凭据是对的，只是没开机器人能力：登录能用，私信和卡片不能。说清楚。
            return {"ok": True, "bot": None, "warning": str(e)}
    return {"ok": True, "bot": {"name": bot.get("app_name") or bot.get("name") or "",
                                "open_id": bot.get("open_id") or ""}}


async def send_card(receive_id_type: str, receive_id: str, card: dict[str, Any]) -> None:
    """以应用身份发一张卡片（私信 open_id，或群 chat_id）。失败抛 FeishuAppError。"""
    import json

    app = await get_raw()
    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
            token = await tenant_token(app, client)
            r = await client.post(
                f"{hosts(app['domain'])['open']}/open-apis/im/v1/messages",
                params={"receive_id_type": receive_id_type},
                headers={"Authorization": f"Bearer {token}"},
                json={"receive_id": receive_id, "msg_type": "interactive",
                      "content": json.dumps(card, ensure_ascii=False)},
            )
    except httpx.HTTPError as e:
        raise FeishuAppError(output_lang.t(f"飞书请求失败：{e}", f"Feishu request failed: {e}"),
                             retryable=True) from e
    body_ok(r, output_lang.t("发送飞书消息", "Sending the Feishu message"))

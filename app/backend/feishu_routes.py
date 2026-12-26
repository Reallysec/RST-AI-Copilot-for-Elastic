# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""飞书集成的 HTTP 面：应用配置、解绑，以及登录页问的「显示不显示扫码区」。

应用配置给私信和云文档用，所以在核心里。扫码登录和卡片按钮回调是企业版功能，
实现在 ``ee/feishu_login.py``。
"""

from __future__ import annotations

import os
from typing import Any

from fastapi import APIRouter, Request

from . import audit, feature_unlock, feishu_app, session_auth, user_db
from . import license_state as ls
from .api_errors import ApiError
from .auth import current_user, require_admin

router = APIRouter(tags=["feishu"])

# 两个回调的处理函数在 ee/feishu_login.py；地址放这里，配置页要显示。
CALLBACK_PATH = "/api/auth/feishu/callback"
CARD_CALLBACK_PATH = "/api/feishu/card-callback"


# ───────────────────────────── 公共 ─────────────────────────────


def public_base(request: Request) -> str:
    """浏览器眼里的本站地址。优先 RST_PUBLIC_BASE_URL —— 回调地址要和飞书后台
    登记的一字不差，从请求头猜在多层代理后面不总是对的。"""
    env = (os.environ.get("RST_PUBLIC_BASE_URL") or "").strip().rstrip("/")
    if env:
        return env
    scheme = "https" if session_auth.request_is_https(request) else "http"
    host = request.headers.get("x-forwarded-host") or request.headers.get("host") or "localhost"
    return f"{scheme}://{host.split(',')[0].strip()}"


@router.get("/api/auth/feishu/config")
async def feishu_login_config() -> dict[str, Any]:
    ee = feature_unlock.load_ee("feishu_login")
    ready, app = await ee.login_ready() if ee is not None else (False, {})
    if not ready:
        return {"enabled": False}
    return {"enabled": True, "app_id": app["app_id"], "domain": app["domain"]}


# ───────────────────────────── 管理面 ─────────────────────────────


async def _admin_payload(request: Request) -> dict[str, Any]:
    raw = await feishu_app.get_raw()
    base = public_base(request)
    return {
        **feishu_app.redact(raw),
        "login_redirect_uri": base + CALLBACK_PATH,
        "card_callback_url": base + CARD_CALLBACK_PATH,
        "public_base_url_set": bool((os.environ.get("RST_PUBLIC_BASE_URL") or "").strip()),
        "multi_user": user_db.enabled(),
        "sso_enabled": not session_auth.login_enabled(),
    }


@router.get("/api/feishu/app")
async def feishu_app_get(request: Request) -> dict[str, Any]:
    require_admin(request)
    return await _admin_payload(request)


@router.put("/api/feishu/app")
async def feishu_app_put(request: Request) -> dict[str, Any]:
    require_admin(request)
    body = await request.json()
    if not isinstance(body, dict):
        raise ApiError("invalid_request", reason="body must be an object")
    # Only switching sign-in ON needs the license. The form always sends the stored value
    # back, and refusing one that was already on would block every other Feishu setting;
    # sign-in itself stays off without the license (ee/feishu_login).
    if (body.get("login_enabled") and not ls.premium_entitled(feishu_app.LOGIN_FEATURE)
            and not (await feishu_app.get_raw())["login_enabled"]):
        raise ApiError("feishu_login_needs_enterprise", 403)
    await feishu_app.save(body)
    audit.fire_and_forget(audit.write_event("feishu_app_updated", user=current_user(request),
                                            extra={"login_enabled": bool(body.get("login_enabled"))}))
    return await _admin_payload(request)


@router.post("/api/feishu/app/test")
async def feishu_app_test(request: Request) -> dict[str, Any]:
    require_admin(request)
    return await feishu_app.test_connection()


@router.delete("/api/feishu/bindings/{username}")
async def feishu_unbind(username: str, request: Request) -> dict[str, Any]:
    """解绑：之后这个飞书账号再扫码会另建一个新账号（自动建号规则），不会回到这里。
    已有会话不动 —— 要切断访问用「停用」，那条路会顺手撤会话。"""
    import asyncio

    require_admin(request)
    if not user_db.get(username):
        raise ApiError("user_not_found", 404, name=username)
    await asyncio.to_thread(user_db.set_feishu_binding, username, open_id=None)
    audit.fire_and_forget(audit.write_event("feishu_unbound", user=current_user(request),
                                            extra={"target": username}))
    return {"ok": True}

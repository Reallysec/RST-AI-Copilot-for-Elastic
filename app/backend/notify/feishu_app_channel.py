# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""飞书应用私信渠道 —— 以自建应用的机器人身份，把卡片直接发给人（或群）。

和群机器人 webhook（notify/feishu.py）的区别：
  * 收件人是**本产品的账号**（扫码登录时绑定了飞书 open_id），不是一个群地址。
    投递时才把用户名解析成 open_id —— 账号停用、解绑之后排队中的消息不再发给他。
  * 也可以填群的 chat_id（应用机器人要先被拉进群）。
  * 企业版的卡片上带回调按钮（已处置 / 误报 / 升级）。webhook 机器人发的卡片按钮
    不能回调，只有应用发的才行 —— 这是这条渠道存在的主要理由。

卡片版式复用 feishu.render，只是取出 card 本体、加上按钮。
"""

from __future__ import annotations

import logging
from typing import Any

from . import feishu
from .errors import ChannelError
from .payload import Payload
from .. import license_state, output_lang
from ..api_errors import ApiError

logger = logging.getLogger("rst.notify.feishu_app")

STATUS_ACTIONS = ("handled", "fp", "escalated")


def _status_buttons(payload: Payload) -> dict[str, Any] | None:
    kind = payload.extra.get("status_kind")
    sid = payload.extra.get("status_id")
    if not kind or not sid:
        return None
    # 回调是企业版功能（ee/feishu_login.py）。没有它按钮点了也没用，不显示。
    if not license_state.premium_entitled("sso_oidc"):
        return None
    t = output_lang.t
    labels = {
        "handled": t("已处置", "Handled"),
        "fp": t("误报", "False positive"),
        "escalated": t("升级", "Escalate"),
    }
    return {
        "tag": "action",
        "actions": [
            {
                "tag": "button",
                "text": {"tag": "plain_text", "content": labels[s]},
                "type": "danger" if s == "escalated" else "default",
                # 回调里只认这三个键；操作人和权限由回调那头按 open_id 现查。
                "value": {"rst": "status", "kind": kind, "id": sid, "status": s},
            }
            for s in STATUS_ACTIONS
        ],
    }


def render(payload: Payload) -> dict[str, Any]:
    card = feishu.render(payload)["card"]
    buttons = _status_buttons(payload)
    if buttons:
        elements = list(card["elements"])
        # 放在页脚（最后一个 note）前面。
        elements.insert(len(elements) - 1, buttons)
        card = {**card, "elements": elements}
    return {"card": card}


def validate_target(target: dict[str, Any]) -> None:
    users = [u for u in (target.get("feishu_users") or []) if str(u).strip()]
    chats = [c for c in (target.get("chat_ids") or []) if str(c).strip()]
    if not users and not chats:
        raise ApiError("feishu_app_recipients_required")


async def send(target: dict[str, Any], body: dict[str, Any]) -> None:
    from .. import feishu_app, user_db

    users = [str(u).strip() for u in (target.get("feishu_users") or []) if str(u).strip()]
    chats = [str(c).strip() for c in (target.get("chat_ids") or []) if str(c).strip()]
    recipients: list[tuple[str, str]] = [("open_id", oid) for _, oid in user_db.feishu_recipients(users)]
    recipients += [("chat_id", c) for c in chats]
    if not recipients:
        raise ChannelError(output_lang.t(
            "没有可投递的收件人：所选账号都未绑定飞书（需先扫码登录一次）或已停用",
            "No deliverable recipients: none of the selected accounts has a Feishu binding "
            "(they must sign in with Feishu once) or they are disabled"), retryable=False)
    card = body.get("card") or {}
    errors: list[str] = []
    retryable = False
    for id_type, rid in recipients:
        try:
            await feishu_app.send_card(id_type, rid, card)
        except feishu_app.FeishuAppError as e:
            errors.append(str(e))
            retryable = retryable or e.retryable
    if errors:
        # ponytail: 部分成功时整条重试会让已收到的人再收一次 —— 少见（同一个应用、
        # 同一张卡），宁可重复不漏发。按收件人拆投递文档是下一步。
        raise ChannelError(f"{len(errors)}/{len(recipients)}: {errors[0]}", retryable=retryable)

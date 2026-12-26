# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""飞书应用私信：卡片内容、收件人解析。扫码登录和卡片回调在 tests/ee/test_feishu_login.py。
"""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from backend import feishu_app, user_db  # noqa: E402
from backend import license_state as ls  # noqa: E402
from backend.api_errors import ApiError  # noqa: E402
from backend.notify import channels, feishu_app_channel, payload as payload_mod  # noqa: E402

# ---- 私信卡片 ---------------------------------------------------------------


def test_alert_card_gets_status_buttons_bound_to_alert_id():
    ev = payload_mod.from_alert({"severity": "high", "rule_name": "r", "alert_id": "A1"})
    card = channels.render("feishu_app", ev)["card"]
    actions = [e for e in card["elements"] if e.get("tag") == "action"]
    assert len(actions) == 1
    values = [b["value"] for b in actions[0]["actions"]]
    assert {v["status"] for v in values} == {"handled", "fp", "escalated"}
    assert all(v == {"rst": "status", "kind": "alert_status", "id": "A1", "status": v["status"]} for v in values)
    assert card["elements"][-1]["tag"] == "note"  # 页脚仍在最后


def test_no_status_buttons_without_the_callback(monkeypatch):
    """按钮的回调是企业版功能：没有它就别显示点了没反应的按钮。"""
    monkeypatch.setattr(ls, "premium_entitled", lambda _f: False)
    ev = payload_mod.from_alert({"severity": "high", "rule_name": "r", "alert_id": "A1"})
    card = channels.render("feishu_app", ev)["card"]
    assert not [e for e in card["elements"] if e.get("tag") == "action"]
    assert card["elements"][-1]["tag"] == "note"


def test_escalation_card_writes_triage_status_and_investigation_has_no_buttons():
    ev = payload_mod.from_alert({"severity": "high", "rule_name": "r", "cluster_id": "C9"})
    card = channels.render("feishu_app", ev)["card"]
    act = next(e for e in card["elements"] if e.get("tag") == "action")
    assert act["actions"][0]["value"]["kind"] == "triage_status"
    plain = channels.render("feishu_app", payload_mod.from_alert({"severity": "low", "rule_name": "x"}))["card"]
    assert not [e for e in plain["elements"] if e.get("tag") == "action"]


def test_feishu_app_target_needs_a_recipient():
    with pytest.raises(ApiError):
        channels.validate_target("feishu_app", {"feishu_users": [], "chat_ids": [" "]})
    channels.validate_target("feishu_app", {"feishu_users": ["alice"]})


@pytest.mark.asyncio
async def test_send_resolves_usernames_to_open_ids(monkeypatch):
    sent = []

    async def fake_send(id_type, rid, card):
        sent.append((id_type, rid))

    monkeypatch.setattr(feishu_app, "send_card", fake_send)
    monkeypatch.setattr(user_db, "feishu_recipients", lambda names: [("alice", "ou_a")] if "alice" in names else [])
    await feishu_app_channel.send({"feishu_users": ["alice", "bob"], "chat_ids": ["oc_1"]}, {"card": {}})
    assert sent == [("open_id", "ou_a"), ("chat_id", "oc_1")]


@pytest.mark.asyncio
async def test_send_with_no_bound_recipient_is_not_retryable(monkeypatch):
    from backend.notify.errors import ChannelError

    monkeypatch.setattr(user_db, "feishu_recipients", lambda names: [])
    with pytest.raises(ChannelError) as ei:
        await feishu_app_channel.send({"feishu_users": ["bob"]}, {"card": {}})
    assert ei.value.retryable is False

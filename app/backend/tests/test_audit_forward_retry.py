# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""审计外发：转发失败在记录本体上留痕（转发器自己的重试在 tests/ee/test_audit_sinks.py）。

需要先说清楚这里**不**保证什么：审计事件本身不会因为转发失败而丢 —— ES 审计索引
才是记录本体，syslog / webhook 是额外的投递目标（见 ee/audit_sinks 模块注释）。所以
这几条测试盯的是「转发这一次」的可靠性和可观测性，不是事件的持久化。
"""
import sys
from pathlib import Path

_APP = Path(__file__).resolve().parent.parent.parent  # .../app
if str(_APP) not in sys.path:
    sys.path.insert(0, str(_APP))

import pytest  # noqa: E402

from backend import audit  # noqa: E402


# ── 记录本体上的留痕 ────────────────────────────────────────────────────

class _FailingSink:
    kind = "webhook"

    async def write(self, event):
        return False


class _OkSink:
    kind = "syslog"

    async def write(self, event):
        return True


class _ES:
    def __init__(self):
        self.updates = []

    async def index(self, **kw):
        return {"_id": "abc123"}

    async def update(self, index=None, id=None, doc=None):
        self.updates.append((index, id, doc))


@pytest.mark.anyio
async def test_failed_forward_is_marked_on_the_record(monkeypatch):
    es = _ES()
    monkeypatch.setattr(audit, "get_es", lambda: es)
    monkeypatch.setattr(audit, "_enabled", lambda: True)
    monkeypatch.setattr(audit, "_data_stream_mode", lambda: False)
    monkeypatch.setattr(audit, "_get_sinks", lambda: [_FailingSink(), _OkSink()])

    await audit.write_event("execute")

    assert len(es.updates) == 1
    _, doc_id, doc = es.updates[0]
    assert doc_id == "abc123"
    assert doc == {"forward_failed": ["webhook"]}, "只该记下真的没送到的那个"


@pytest.mark.anyio
async def test_no_mark_when_every_sink_delivered(monkeypatch):
    es = _ES()
    monkeypatch.setattr(audit, "get_es", lambda: es)
    monkeypatch.setattr(audit, "_enabled", lambda: True)
    monkeypatch.setattr(audit, "_data_stream_mode", lambda: False)
    monkeypatch.setattr(audit, "_get_sinks", lambda: [_OkSink()])

    await audit.write_event("execute")
    assert es.updates == [], "正常情况下审计写入量不该增加"


@pytest.mark.anyio
async def test_data_stream_mode_does_not_update(monkeypatch):
    """data stream 只追加，update 会被 ES 拒绝 —— 不为了留痕破坏 ILM 的前提。"""
    es = _ES()
    monkeypatch.setattr(audit, "get_es", lambda: es)
    monkeypatch.setattr(audit, "_enabled", lambda: True)
    monkeypatch.setattr(audit, "_data_stream_mode", lambda: True)
    monkeypatch.setattr(audit, "_get_sinks", lambda: [_FailingSink()])

    await audit.write_event("execute")
    assert es.updates == []


@pytest.mark.anyio
async def test_a_sink_that_raises_counts_as_failed(monkeypatch):
    """契约说实现不该抛，但抛了也不能被当成送达。"""

    class _Boom:
        kind = "webhook"

        async def write(self, event):
            raise RuntimeError("boom")

    es = _ES()
    monkeypatch.setattr(audit, "get_es", lambda: es)
    monkeypatch.setattr(audit, "_enabled", lambda: True)
    monkeypatch.setattr(audit, "_data_stream_mode", lambda: False)
    monkeypatch.setattr(audit, "_get_sinks", lambda: [_Boom()])

    await audit.write_event("execute")
    assert es.updates and es.updates[0][2] == {"forward_failed": ["webhook"]}

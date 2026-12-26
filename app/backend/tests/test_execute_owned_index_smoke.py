# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""/api/execute 整条路径：`_all`、空索引名、lookup 运行时字段都在路由层被拒，
请求根本到不了 ES（2026-12-22 审计在真 ES 8.12 上用这三种写法读到过通知配置）。"""
import sys
from pathlib import Path

_APP = Path(__file__).resolve().parent.parent.parent
if str(_APP) not in sys.path:
    sys.path.insert(0, str(_APP))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from backend import license_state as ls  # noqa: E402
from backend import main  # noqa: E402


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(ls, "get_state", lambda: {"status": "active"})

    async def _must_not_run(*a, **k):
        raise AssertionError("query reached Elasticsearch")

    monkeypatch.setattr(main, "execute_search", _must_not_run)
    return TestClient(main.app)


@pytest.mark.parametrize("index", ["_all", "", ".ds-.rst_copilot_audit-2026.12.22-000001"])
def test_all_indices_target_refused(client, index):
    r = client.post("/api/execute", json={"index": index, "dsl": {"query": {"match_all": {}}}})
    assert r.status_code == 403, r.text


def test_lookup_runtime_field_refused(client):
    dsl = {"runtime_mappings": {"x": {"type": "lookup", "target_index": ".rst_copilot_notify_config",
                                      "input_field": "user.name", "target_field": "owner",
                                      "fetch_fields": ["*"]}}, "fields": ["x"]}
    r = client.post("/api/execute", json={"index": "logs-*", "dsl": dsl})
    assert r.status_code == 400, r.text

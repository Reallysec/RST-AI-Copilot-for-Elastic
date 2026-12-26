# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""运营报告里的审计失败数要把两种拼法都算上（审计 M-19 的同源问题）。

查询路径写 outcome="fail"，发版任务和 settings.save 写 "failure"。reports.py
原来只认 "fail"：一个窗口里全是 settings.save 失败时，报告写「失败 0、成功率 100%」。
"""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from backend import reports  # noqa: E402


class _FakeES:
    async def search(self, *a, **kw):
        body = {
            "hits": {"total": {"value": 10}},
            "aggregations": {
                "outcomes": {"buckets": [
                    {"key": "success", "doc_count": 6},
                    {"key": "fail", "doc_count": 1},
                    {"key": "failure", "doc_count": 3},
                ]},
                "by_action": {"buckets": [
                    {"key": "settings.save", "doc_count": 4, "outcome": {"buckets": [
                        {"key": "success", "doc_count": 1},
                        {"key": "failure", "doc_count": 3},
                    ]}},
                    {"key": "query", "doc_count": 6, "outcome": {"buckets": [
                        {"key": "success", "doc_count": 5},
                        {"key": "fail", "doc_count": 1},
                    ]}},
                ]},
            },
        }
        return type("R", (), {"body": body})()


@pytest.mark.asyncio
async def test_both_failure_spellings_count_as_failures(monkeypatch):
    monkeypatch.setattr(reports, "get_es", lambda: _FakeES())
    s = await reports._summarize_audit("2026-11-21T00:00:00Z", "2026-11-22T00:00:00Z")
    assert s["fail"] == 4
    assert s["success"] == 6
    assert s["success_rate"] == pytest.approx(0.6)
    by = {a["action"]: a for a in s["by_action"]}
    assert by["settings.save"]["fail"] == 3
    assert by["query"]["fail"] == 1

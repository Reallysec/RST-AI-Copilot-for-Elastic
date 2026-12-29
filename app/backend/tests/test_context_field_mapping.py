# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""Related logs are found whichever way the alert subject is mapped.

Regression: the lookup asked `user.name.keyword` first and stopped at its answer.
ECS data streams (`logs-*-*`) map `user.name` as `keyword` with no subfield, so ES
answered 0 hits without an error, and every investigation ran with no context.

Runs against a real Elasticsearch: a stub cannot tell "no such field" from "no
such value". Skipped when none is reachable.
"""
import json
import os
import urllib.error
import urllib.request
import uuid
from datetime import datetime, timezone

import pytest

from backend import es_client, investigate

ES_URL = os.environ.get("ES_URL", "http://localhost:9200").rstrip("/")


def _es(method, path, body=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(f"{ES_URL}/{path}", data, {"content-type": "application/json"}, method=method)
    with urllib.request.urlopen(req, timeout=20) as r:
        return r.status


def _es_up() -> bool:
    try:
        with urllib.request.urlopen(ES_URL, timeout=2) as r:
            return r.status == 200
    except (urllib.error.URLError, OSError, TimeoutError):
        return False


pytestmark = pytest.mark.skipif(not _es_up(), reason=f"needs a live ES at {ES_URL}")

NOW = datetime.now(timezone.utc).isoformat()


def _doc(user, ip):
    return {"@timestamp": NOW, "user": {"name": user}, "source": {"ip": ip}}


@pytest.fixture
def indices():
    """`<p>-ecs` maps the fields the ECS way, `<p>-dyn` leaves them to dynamic mapping."""
    p = f"rst-test-ctx-{uuid.uuid4().hex[:8]}"
    names = [f"{p}-ecs", f"{p}-dyn"]
    try:
        _es("PUT", names[0], {"mappings": {"properties": {
            "@timestamp": {"type": "date"},
            "user": {"properties": {"name": {"type": "keyword"}}},
            "source": {"properties": {"ip": {"type": "ip"}}},
        }}})
        _es("PUT", names[1])
        for name in names:
            _es("PUT", f"{name}/_doc/hit?refresh=true", _doc("backup", "198.51.100.7"))
            _es("PUT", f"{name}/_doc/other?refresh=true", _doc("svc backup", "198.51.100.8"))
        yield p
    finally:
        for name in names:
            try:
                _es("DELETE", name)
            except urllib.error.HTTPError:
                pass


@pytest.fixture(autouse=True)
async def _es_client_per_loop(monkeypatch):
    """The module-global client is bound to the loop that made it; drop it around each test."""
    monkeypatch.setenv("ES_URL", ES_URL)

    async def _drop():
        try:
            await es_client.close_es()
        except Exception:  # noqa: BLE001 — a client bound to a dead loop
            es_client._es = None

    await _drop()
    yield
    await _drop()


SUBJECTS = [{"user": {"name": "backup"}}, {"source": {"ip": "198.51.100.7"}}]


# "other" must stay out: on a dynamic `text` field a bare term matches single words.
@pytest.mark.anyio
@pytest.mark.parametrize("subject", SUBJECTS, ids=["keyword", "ip"])
@pytest.mark.parametrize("suffix, expected", [("-ecs", 1), ("-dyn", 1), ("-*", 2)])
async def test_related_logs_are_found(indices, subject, suffix, expected):
    rows = await investigate._gather_context({"@timestamp": NOW, **subject}, indices + suffix, 30)
    assert [r["_id"] for r in rows] == ["hit"] * expected


@pytest.mark.anyio
@pytest.mark.parametrize("alert", [
    {"user.name": "backup"},                                # flat key
    {"user": {"name": ["backup", "nobody"]}},               # several values
    {"host": {"ip": ["10.0.0.1"]}, "user": {"name": "backup"}},
], ids=["flat", "list", "host-object"])
async def test_subject_shapes(indices, alert):
    rows = await investigate._gather_context({"@timestamp": NOW, **alert}, f"{indices}-*", 30)
    assert [r["_id"] for r in rows] == ["hit", "hit"]


@pytest.mark.anyio
async def test_a_security_alert_leads_to_the_logs_behind_it(indices):
    """The UI sends the alerts index. The rule ran a day after the event."""
    alert = {
        "@timestamp": "2020-01-02T00:00:00Z", "kibana.alert.original_time": NOW, "user": {"name": "backup"},
        "kibana.alert.rule.parameters": {"index": [f"{indices}-*", "no-such-index-*", "-*excluded*"]},
    }
    rows = await investigate._gather_context(alert, ".alerts-security.alerts-default", 30)
    assert [r["_id"] for r in rows] == ["hit", "hit"]

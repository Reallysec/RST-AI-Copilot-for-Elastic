# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""One-click install: the gateway's half (request into the spool, status out of the
read-only mount). The host half is deploy/test_rst_update.sh."""
from __future__ import annotations

import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import pytest

_APP = Path(__file__).resolve().parent.parent.parent
if str(_APP) not in sys.path:
    sys.path.insert(0, str(_APP))

os.environ.pop("RST_GATEWAY_SHARED_SECRET", None)
os.environ.pop("RST_ADMIN_TOKEN", None)

from backend import release_updater as ru  # noqa: E402
from backend.api_errors import ApiError  # noqa: E402


def _iso(t: float) -> str:
    return datetime.fromtimestamp(t, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


@pytest.fixture
def dirs(tmp_path, monkeypatch):
    rel, st, state = tmp_path / "release", tmp_path / "public", tmp_path / "state"
    for d in (rel, st, state):
        d.mkdir()
    monkeypatch.setenv("RST_RELEASE_DIR", str(rel))
    monkeypatch.setenv("RST_UPDATER_STATUS_DIR", str(st))
    monkeypatch.setenv("RST_STATE_DIR", str(state))
    return rel, st


def _alive(st: Path, age: float = 1.0) -> None:
    (st / "heartbeat").write_text(_iso(time.time() - age) + "\n")
    (st / "updater_version").write_text("1\n")


def _job(st: Path, **kw) -> None:
    job = {"job_id": "1-abc", "action": "install", "state": "succeeded", "step": "done",
           "version_from": "1.2.24", "version_to": "1.2.25", "requested_by": "alice"}
    job.update(kw)
    (st / "status.json").write_text(json.dumps(job))


def test_no_daemon_is_reported_and_refused(dirs):
    s = ru.status()
    assert s["available"] is False and s["job"] is None
    with pytest.raises(ApiError) as ei:
        ru.request("install", "1.2.25", "alice")
    assert ei.value.code == "updater_not_running"


def test_stale_heartbeat_means_not_running(dirs):
    _, st = dirs
    _alive(st, age=ru.HEARTBEAT_STALE_S + 5)
    assert ru.status()["available"] is False


def test_request_written_atomically_with_only_the_needed_fields(dirs):
    rel, st = dirs
    _alive(st)
    out = ru.request("install", "1.2.25", "alice<script>")
    body = json.loads((rel / "spool" / "request.json").read_text())
    assert body["id"] == out["job_id"] and body["action"] == "install" and body["version"] == "1.2.25"
    assert body["requested_by"] == "alicescript"  # stripped to the daemon's charset
    assert not list((rel / "spool").glob(".request.*"))  # no temp file left behind
    assert ru.status()["pending"] is True


def test_second_request_refused_while_one_is_pending_or_running(dirs):
    rel, st = dirs
    _alive(st)
    ru.request("install", "1.2.25", "a")
    with pytest.raises(ApiError) as ei:
        ru.request("rollback", None, "a")
    assert ei.value.code == "update_in_progress"
    (rel / "spool" / "request.json").unlink()
    _job(st, state="running", step="load")
    with pytest.raises(ApiError):
        ru.request("install", "1.2.25", "a")


def test_a_request_nobody_picked_up_goes_stale(dirs):
    rel, st = dirs
    _alive(st)
    ru.request("install", "1.2.25", "a")
    old = time.time() - ru.REQUEST_STALE_S - 10
    os.utime(rel / "spool" / "request.json", (old, old))
    ru.request("install", "1.2.25", "a")  # replaced, not refused


@pytest.mark.parametrize("action,version", [("install", ""), ("install", "1.2;rm"), ("exec", "1.2.25")])
def test_bad_requests_rejected(dirs, action, version):
    _, st = dirs
    _alive(st)
    with pytest.raises(ApiError):
        ru.request(action, version, "a")


def test_status_ignores_a_damaged_or_hostile_status_file(dirs):
    _, st = dirs
    _alive(st)
    (st / "status.json").write_text("{not json")
    assert ru.status()["job"] is None
    _job(st, state="pwned")
    assert ru.status()["job"] is None
    # The daemon strips quotes/backslashes/control chars (json_safe); a value that
    # still has them didn't come from it. (The UI renders text, never HTML.)
    _job(st, message='a"b\nc', step="evil")
    job = ru.status()["job"]
    assert job["message"] == "a b c" and job["step"] == ""


def test_finished_job_audited_once(dirs):
    _, st = dirs
    _alive(st)
    _job(st)
    s = ru.status()
    assert ru.unaudited_result(s)["job_id"] == "1-abc"
    assert ru.unaudited_result(s) is None
    _job(st, job_id="2-def", state="running")
    assert ru.unaudited_result(ru.status()) is None  # not finished yet


# ---- routes ----------------------------------------------------------------


@pytest.fixture
def client(dirs, monkeypatch):
    from fastapi.testclient import TestClient

    from backend import release_store
    from backend.main import app

    monkeypatch.setattr(release_store, "status", lambda: {"staged_version": "1.2.25"})
    with TestClient(app) as c:
        yield c


def test_install_route_requires_the_staged_version(client, dirs):
    _, st = dirs
    _alive(st)
    r = client.post("/api/admin/release/install", json={"version": "1.2.26"})
    assert r.status_code == 409 and r.json()["code"] == "release_not_staged"
    r = client.post("/api/admin/release/install", json={"version": "1.2.25"})
    assert r.status_code == 200 and r.json()["job_id"]


def test_install_route_without_daemon_says_how_to_install_it(client):
    r = client.post("/api/admin/release/install", json={"version": "1.2.25"})
    assert r.status_code == 409 and r.json()["code"] == "updater_not_running"
    assert "--install-service" in r.json()["detail"]


def test_status_route_carries_updater_state(client, dirs):
    _, st = dirs
    _alive(st)
    _job(st, state="rolled_back", message="health check failed")
    (st / "job.log").write_text("[rst-update] step: health\n")
    body = client.get("/api/admin/release/status").json()
    assert body["updater"]["available"] is True
    assert body["updater"]["job"]["state"] == "rolled_back"
    assert "step: health" in body["updater"]["log"]


def test_rollback_route_queues_a_rollback(client, dirs):
    rel, st = dirs
    _alive(st)
    r = client.post("/api/admin/release/rollback")
    assert r.status_code == 200
    assert json.loads((rel / "spool" / "request.json").read_text())["action"] == "rollback"

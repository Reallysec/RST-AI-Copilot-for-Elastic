# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""One-click install: hand a staged release to the host updater, report its progress.

The gateway can't run docker, so installing has always been the host's job
(`deploy/rst-update.sh`). Up to 1.2.24 that meant an operator with sudo on the host;
from 1.2.25 the same script can run as a root systemd service (`--serve`) that
picks up requests from here. The split follows RST AI Fabric's updater:

  * The gateway WRITES one small file, ``<release dir>/spool/request.json``:
    ``{id, action: install|rollback, version, requested_by, requested_at}``.
    The daemon trusts nothing else in it: it re-verifies the signed manifest and
    the bundle itself, refuses a version that isn't what is staged, and takes the
    running version from the host's own .env.
  * The daemon WRITES status into ``.rst-update/public/`` on the host, mounted
    here READ-ONLY (``RST_UPDATER_STATUS_DIR``). A compromised gateway can ask
    for the latest signed release to be installed, and nothing more; it cannot
    write the outcome the console shows.

No daemon (an install that predates 1.2.25, or a host without systemd) is a normal
state: the console then shows the one-time command that installs it, and the
manual `sudo ./deploy/rst-update.sh` keeps working as before.
"""
from __future__ import annotations

import json
import logging
import os
import re
import secrets
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .api_errors import ApiError

logger = logging.getLogger("rst.release_updater")

# The daemon rewrites its heartbeat every 5 s; older than this means it's not running.
HEARTBEAT_STALE_S = 30.0
# A request nobody picked up for this long is stale (daemon stopped after we wrote it).
REQUEST_STALE_S = 120.0
_MAX_STATUS_BYTES = 16 * 1024
_MAX_LOG_BYTES = 16 * 1024
_STATES = {"running", "succeeded", "failed", "rolled_back", "interrupted"}
_STEPS = {"queued", "verify", "load", "backup", "switch", "health", "rollback", "done"}
_STR = re.compile(r"^[\w .:;!?%@+/,()'=<>\-\[\]]{0,500}$", re.UNICODE)
_NOT_TEXT = re.compile(r"[^\w .:;!?%@+/,()'=<>\-\[\]]", re.UNICODE)
_VERSION = re.compile(r"^[0-9]+(\.[0-9]+)*$")


def _release_dir() -> Path:
    return Path((os.environ.get("RST_RELEASE_DIR") or "").strip() or "/app/release")


def _status_dir() -> Path:
    return Path((os.environ.get("RST_UPDATER_STATUS_DIR") or "").strip() or "/app/update-status")


def _spool() -> Path:
    return _release_dir() / "spool"


def _request_file() -> Path:
    return _spool() / "request.json"


def _read_small(path: Path, limit: int) -> str | None:
    try:
        if not path.is_file():
            return None
        with path.open("rb") as f:
            return f.read(limit).decode("utf-8", errors="replace")
    except OSError:
        return None


def _parse_iso(value: str | None) -> float | None:
    if not value:
        return None
    try:
        return datetime.strptime(value.strip(), "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc).timestamp()
    except ValueError:
        return None


def _clean_job(raw: dict[str, Any]) -> dict[str, Any] | None:
    """status.json comes from root, but through a file: take only known fields of
    the expected shape, so a damaged file shows as "no job" rather than as junk."""
    if not isinstance(raw, dict):
        return None
    job: dict[str, Any] = {}
    for k in ("job_id", "action", "state", "step", "version_from", "version_to", "requested_by",
              "started_at", "finished_at", "backup_file", "message", "updater_version"):
        v = raw.get(k, "")
        if k == "message" and isinstance(v, str):
            # Free text, shown as text: a stray character costs a space, not the reason.
            v = _NOT_TEXT.sub(" ", v)[:500]
        job[k] = v if isinstance(v, str) and _STR.match(v) else ""
    if job["state"] not in _STATES:
        return None
    if job["step"] not in _STEPS:
        job["step"] = ""
    return job


def status(now: float | None = None) -> dict[str, Any]:
    """What the console shows: is the daemon there, and the last/current job."""
    t = now if now is not None else time.time()
    d = _status_dir()
    beat = _parse_iso((_read_small(d / "heartbeat", 64) or "").strip())
    running = beat is not None and (t - beat) < HEARTBEAT_STALE_S
    version = (_read_small(d / "updater_version", 16) or "").strip()
    job = None
    raw = _read_small(d / "status.json", _MAX_STATUS_BYTES)
    if raw:
        try:
            job = _clean_job(json.loads(raw))
        except ValueError:
            job = None
    log = None
    if job:
        text = _read_small(d / "job.log", _MAX_LOG_BYTES)
        log = text[-_MAX_LOG_BYTES:] if text else ""
    pending = _request_file().exists()
    return {
        "available": running,
        "updater_version": version if version.isdigit() else "",
        "heartbeat_at": datetime.fromtimestamp(beat, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ") if beat else None,
        "pending": pending,
        "job": job,
        "log": log,
    }


def _busy(st: dict[str, Any], now: float) -> bool:
    job = st.get("job") or {}
    if job.get("state") == "running":
        return True
    if not st.get("pending"):
        return False
    try:
        age = now - _request_file().stat().st_mtime
    except OSError:
        return False
    if age > REQUEST_STALE_S:
        # Written when a daemon was there and never picked up: drop it rather than
        # lock the console out forever.
        _request_file().unlink(missing_ok=True)
        return False
    return True


def request(action: str, version: str | None, requested_by: str | None) -> dict[str, Any]:
    """Queue an install/rollback for the host daemon. Returns the job id."""
    if action not in ("install", "rollback"):
        raise ApiError("invalid_request", reason=f"unknown action {action!r}")
    if action == "install" and not (version and _VERSION.match(version)):
        raise ApiError("invalid_request", reason="version required")
    now = time.time()
    st = status(now)
    if not st["available"]:
        raise ApiError("updater_not_running", 409)
    if _busy(st, now):
        raise ApiError("update_in_progress", 409)
    job_id = f"{int(now)}-{secrets.token_hex(6)}"
    by = re.sub(r"[^A-Za-z0-9@._+-]", "", requested_by or "")[:120]
    body = {
        "id": job_id,
        "action": action,
        "version": version or "",
        "requested_by": by,
        "requested_at": datetime.fromtimestamp(now, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    spool = _spool()
    spool.mkdir(parents=True, exist_ok=True)
    tmp = spool / f".request.{job_id}.tmp"
    tmp.write_text(json.dumps(body), encoding="utf-8")
    os.replace(tmp, _request_file())  # atomic: the daemon never reads half a file
    logger.info("update_requested", extra={"job_id": job_id, "action": action, "version": version})
    return {"job_id": job_id}


# ── audit of finished jobs ───────────────────────────────────────────────────
# The daemon has no audit sink; the gateway records each finished job once, the
# first time it sees it (the gateway restarts mid-job, so "when the job ends" is
# whenever the new gateway first reads status).


def _audited_file() -> Path:
    # The default is /app/state in the image, and app/state in a checkout.
    d = (os.environ.get("RST_STATE_DIR") or "").strip()
    return (Path(d) if d else Path(__file__).resolve().parent.parent / "state") / "update_audited"


def unaudited_result(st: dict[str, Any]) -> dict[str, Any] | None:
    """The finished job to audit, or None. Marks it as audited."""
    job = st.get("job") or {}
    jid = job.get("job_id") or ""
    if not jid or job.get("state") in ("running", ""):
        return None
    f = _audited_file()
    try:
        if f.read_text(encoding="utf-8").strip() == jid:
            return None
    except OSError:
        pass
    try:
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(jid, encoding="utf-8")
    except OSError:
        logger.warning("update_audit_mark_failed", exc_info=True)
        return None
    return job

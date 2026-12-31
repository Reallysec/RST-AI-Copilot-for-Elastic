# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""Signed content packs — online prompt / template delivery (§ content-delivery).

Lets the vendor ship prompt / few-shot / detection-template updates to deployed
gateways WITHOUT rebuilding the image. A "content pack" is a signed token in the
exact license wire format ``<base64(json)>.<base64(rsa_pss_sig)>`` (so it reuses
``signed_token.verify_token`` and the same RSA public key trust), carrying:

    {
      "app_id": "rst_elastic_ai_copilot",
      "pack_version": "2026-07-01.1",        # sortable, monotonic (anti-rollback)
      "min_app_version": "1.1.0",
      "created_at": "...",
      "assets": {
        "prompt.nl2dsl.system":     {"kind": "prompt", "body": "..."},
        "prompt.explain.system":    {"kind": "prompt", "body": "..."},
        ...
      }
    }

Verification is MANDATORY and fail-closed: an unsigned / forged / wrong-app /
rolled-back pack is rejected and the current active pack stays. Embedded prompts
(``prompts._DEFAULT_*``) are the always-present floor — a missing/empty pack just
means the gateway uses the built-in defaults, so generation never breaks.

Storage (under the gateway state dir): ``content/packs/<version>.token`` +
``content/current.json`` pointer. Apply is atomic (write token → flip pointer →
reload cache). Two channels, same verification: offline import (admin
endpoint), and online — the gateway's daily check fetches the pack from the
public repository's ``content`` prerelease (license_state.check_for_update).
"""

from __future__ import annotations

import json
import logging
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .signed_token import SignedTokenError, verify_token


class PackSignatureError(SignedTokenError):
    """Signature / app_id failure — an intrusion signal (a forged or foreign
    pack), as opposed to a policy refusal like min_app_version or rollback."""


logger = logging.getLogger("rst.content_store")

APP_ID = "rst_elastic_ai_copilot"
APP_VERSION = os.environ.get("APP_VERSION", "1.1.0")

_active: dict[str, Any] | None = None
_active_meta: dict[str, Any] = {}
_loaded = False


# ── paths / keys ────────────────────────────────────────────────────────────

def _content_dir() -> Path:
    raw = os.environ.get("RST_CONTENT_DIR", "").strip()
    base = Path(raw) if raw else (Path(__file__).parent.parent / "content")
    return base


def _packs_dir() -> Path:
    return _content_dir() / "packs"


def _pointer_file() -> Path:
    return _content_dir() / "current.json"


def _write_pointer(payload: dict[str, Any]) -> None:
    """Atomically flip the active-pack pointer: write a temp file then
    ``os.replace`` it over ``current.json`` (rename is atomic on the same fs),
    so a crash mid-write can never leave a half-written / empty pointer."""
    pointer = _pointer_file()
    pointer.parent.mkdir(parents=True, exist_ok=True)
    tmp = pointer.with_name(pointer.name + ".tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, pointer)


# Signed content packs up to 1.2.31 (it is the license key). Accepted only for packs
# already in this gateway's own archive, which were verified when they were installed.
# A new pack must carry the release key: the license key lives on the license server
# and must not sign updates.
_RETIRED_PACK_KEY = b"""-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAwTYg2qVbcBoqHh85EbXw
CAxb0a2mGKZS+rWjXaFGU07A8cYJkTUvec1e/ElLXCB5MD80fuL28nI0xtBEhrBg
Q7yvAhxCKyyCJ5IEaFjHTGjTQguBIMaG0qRQ1PuwtiAb1Lz2ro+jdtm/aIVfDEFS
mdeaSdfsTgHudzJOe74PToBxXk4yncDiy+PiC97IZ1dgt7BIXgPaiWrwPJEMRUkA
lpVAOIw229CTOHtUPeWc9ib6UJlnSjGeI+KVmpmpUdy/tWUx6cs/ENPjEb5SA4kN
d6aaKpMWInJ2bx99D5LcgOHGhmBfRnYDv9KLpw6BPDd/c4W5BvmuPOlJ1iA53ETW
lQXbTkN95lx+mE9T+J8jrC330d5s+fYYazwCsJo3019VIuRMMcb1CYgL7/DKAjQe
YMCz8SPnCIa5QIyPA69mDu1QJ1k8rvjU1Z4jVcArg1CkULcf4yNKQNab03h1Wdk4
TiuQHaEJKFSXVN3WELciX1LuXrRbF5UcQh4X6LngM1svAgMBAAE=
-----END PUBLIC KEY-----
"""


def _public_pems() -> list[bytes]:
    """Trust anchors for content packs and release manifests.

    The official image (compiled signed_token) trusts only the built-in key, so an env
    var can't make the gateway accept self-signed packs/releases. Plain-Python builds
    also take RST_CONTENT_PUBLIC_KEY (inline PEM) or RST_CONTENT_PUBLIC_KEY_PATH."""
    from . import signed_token
    pems = [signed_token.RELEASE_PUBLIC_KEY]
    if not signed_token.KEY_OVERRIDE_ALLOWED:
        return pems
    inline = os.environ.get("RST_CONTENT_PUBLIC_KEY", "").strip()
    if inline:
        pems.append(inline.encode("utf-8"))
    path = os.environ.get("RST_CONTENT_PUBLIC_KEY_PATH", "").strip()
    if path:
        try:
            pems.append(Path(path).read_bytes())
        except OSError:
            logger.warning("RST_CONTENT_PUBLIC_KEY_PATH is not readable")
    return pems


# ── verification ────────────────────────────────────────────────────────────

_PACK_VERSION_RE = re.compile(r"[0-9A-Za-z][0-9A-Za-z.\-]*")  # e.g. 2026-07-01.1


def verify_pack_token(token: str, *, installed: bool = False) -> dict[str, Any]:
    """Verify signature + envelope. Returns the validated pack dict or raises
    SignedTokenError (reused as the signed-content error type).

    ``installed``: the token comes from the local archive, so the retired key counts."""
    pems = _public_pems()
    if installed:
        pems = [*pems, _RETIRED_PACK_KEY]
    if not pems:
        raise SignedTokenError("no content public key configured")
    try:
        pack = verify_token(token.strip(), pems)  # RSA-PSS verify + decode
    except SignedTokenError as e:
        raise PackSignatureError(f"content pack signature/verify failed: {e}")
    if not isinstance(pack, dict):
        raise SignedTokenError("content pack payload is not an object")
    if pack.get("app_id") != APP_ID:
        raise PackSignatureError(f"content pack app_id mismatch: {pack.get('app_id')!r} != {APP_ID!r}")
    if not isinstance(pack.get("pack_version"), str) or not pack["pack_version"].strip():
        raise SignedTokenError("content pack missing pack_version")
    # pack_version 直接拼进文件名（packs/<version>.token）。签名只证明是我们签的，
    # 不证明签的时候没手滑 —— 字符集收死，".." 和路径分隔符一律不收。
    if not _PACK_VERSION_RE.fullmatch(pack["pack_version"]) or ".." in pack["pack_version"]:
        raise SignedTokenError(f"content pack has an unsafe pack_version: {pack['pack_version']!r}")
    if not isinstance(pack.get("assets"), dict):
        raise SignedTokenError("content pack missing assets object")
    min_app = pack.get("min_app_version")
    if isinstance(min_app, str) and min_app.strip() and _ver_tuple(min_app) > _ver_tuple(APP_VERSION):
        raise SignedTokenError(
            f"content pack needs app >= {min_app}; this gateway is {APP_VERSION}. Upgrade the gateway."
        )
    return pack


def _ver_tuple(v: str) -> tuple[int, ...]:
    """App version → int tuple for the min_app_version gate. Each segment keeps
    only its *leading* digits ("0-rc1" → 0, not 01), non-numeric segments → 0,
    so "1.1.0-rc1" → (1, 1, 0)."""
    out: list[int] = []
    for part in str(v).split("."):
        m = re.match(r"\d+", part)
        out.append(int(m.group()) if m else 0)
    return tuple(out)


def _version_key(v: str) -> tuple[str, int]:
    """Order/compare pack versions of the form '2026-07-01.1'. Returns
    (date_part, suffix_int): the ISO date segment sorts lexicographically (=
    chronologically) and the '.N' suffix compares as an int so '.10' > '.9'."""
    s = str(v).strip()
    date_part, dot, suffix = s.rpartition(".")
    if not dot:  # no '.N' suffix — whole string is the date segment
        return (s, 0)
    try:
        return (date_part, int(suffix))
    except ValueError:
        return (s, 0)


# ── load / cache ────────────────────────────────────────────────────────────

def _load() -> None:
    global _active, _active_meta, _loaded
    _loaded = True
    _active, _active_meta = None, {}
    try:
        ptr = json.loads(_pointer_file().read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        return  # no active pack — defaults floor
    version = ptr.get("active_version")
    if not version:
        return
    try:
        token = (_packs_dir() / f"{version}.token").read_text(encoding="utf-8")
        pack = verify_pack_token(token, installed=True)  # re-verify on load (tamper-evident at rest)
    except Exception as e:  # noqa: BLE001
        logger.warning("content_active_load_failed", extra={"version": version, "error": str(e)})
        return
    _active = pack
    _active_meta = {
        "active_version": version,
        "applied_at": ptr.get("applied_at"),
        "applied_by": ptr.get("applied_by"),
        "source": ptr.get("source"),
    }


def reload() -> None:
    """Drop the cache so the next get() re-reads the active pack from disk."""
    global _loaded
    _loaded = False


def get(asset_id: str, default: str) -> str:
    """Active pack's asset body, or the embedded default (the floor)."""
    if not _loaded:
        _load()
    if _active:
        asset = (_active.get("assets") or {}).get(asset_id)
        if isinstance(asset, dict):
            body = asset.get("body")
            if isinstance(body, str) and body.strip():
                return body
    return default


def active_version() -> str | None:
    if not _loaded:
        _load()
    return _active_meta.get("active_version") if _active else None


# ── apply / rollback / status ───────────────────────────────────────────────

def apply(token: str, *, actor: str | None, source: str = "offline") -> dict[str, Any]:
    """Verify + install + activate a content pack. Atomic, anti-rollback.
    Returns the new status. Raises SignedTokenError on a bad pack."""
    pack = verify_pack_token(token)
    version = pack["pack_version"]
    cur = active_version()
    if cur and _version_key(version) <= _version_key(cur):
        raise SignedTokenError(f"content pack {version} is not newer than active {cur} (rollback blocked)")

    _packs_dir().mkdir(parents=True, exist_ok=True)
    (_packs_dir() / f"{version}.token").write_text(token.strip(), encoding="utf-8")
    _write_pointer(
        {
            "active_version": version,
            "applied_at": datetime.now(timezone.utc).isoformat(),
            "applied_by": actor,
            "source": source,
        }
    )
    reload()
    logger.info("content_applied", extra={"version": version, "source": source, "actor": actor})
    return status()


def store(token: str) -> str:
    """Verify and archive a pack without activating it (RST_CONTENT_AUTO_APPLY=0).
    An admin activates it later through rollback(version). Returns the version."""
    version = verify_pack_token(token)["pack_version"]
    _packs_dir().mkdir(parents=True, exist_ok=True)
    (_packs_dir() / f"{version}.token").write_text(token.strip(), encoding="utf-8")
    logger.info("content_stored", extra={"version": version})
    return version


def rollback(version: str, *, actor: str | None) -> dict[str, Any]:
    """Re-activate a previously-installed pack version (verify it still passes)."""
    token_path = _packs_dir() / f"{version}.token"
    if not token_path.exists():
        raise SignedTokenError(f"content pack version {version} is not in the local archive")
    verify_pack_token(token_path.read_text(encoding="utf-8"), installed=True)  # still valid?
    _write_pointer(
        {
            "active_version": version,
            "applied_at": datetime.now(timezone.utc).isoformat(),
            "applied_by": actor,
            "source": "rollback",
        }
    )
    reload()
    logger.info("content_rolled_back", extra={"version": version, "actor": actor})
    return status()


def list_versions() -> list[str]:
    try:
        return sorted((p.stem for p in _packs_dir().glob("*.token")), key=_version_key)
    except Exception:  # noqa: BLE001
        return []


def status() -> dict[str, Any]:
    if not _loaded:
        _load()
    return {
        "active_version": _active_meta.get("active_version") if _active else None,
        "applied_at": _active_meta.get("applied_at"),
        "applied_by": _active_meta.get("applied_by"),
        "source": _active_meta.get("source"),
        "asset_count": len((_active or {}).get("assets") or {}),
        "available_versions": list_versions(),
        "signed": True,
    }

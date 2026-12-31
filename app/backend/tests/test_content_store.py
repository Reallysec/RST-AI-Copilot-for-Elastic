# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""Tests for signed content packs (online prompt delivery).

Mints REAL RSA-PSS packs with an ephemeral keypair (no license server / ES
needed) and runs them through the actual content_store verify/apply/rollback —
the security-critical path: signature, tamper-reject, wrong-app, min-app gate,
anti-rollback, and the embedded-defaults floor.
"""
from __future__ import annotations

import base64
import json
import os
import sys
from pathlib import Path

import pytest
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa

_APP = Path(__file__).resolve().parent.parent.parent  # .../app
if str(_APP) not in sys.path:
    sys.path.insert(0, str(_APP))

from backend import content_store  # noqa: E402
from backend.signed_token import SignedTokenError  # noqa: E402


def _sign(priv, pack: dict) -> str:
    payload_json = json.dumps(pack, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    payload_b64 = base64.b64encode(payload_json.encode("utf-8")).decode("ascii")
    sig = priv.sign(
        payload_b64.encode("ascii"),
        padding.PSS(mgf=padding.MGF1(hashes.SHA256()), salt_length=padding.PSS.MAX_LENGTH),
        hashes.SHA256(),
    )
    return payload_b64 + "." + base64.b64encode(sig).decode("ascii")


def _pack(version="2026-07-01.1", body="OVERRIDE", app_id="rst_elastic_ai_copilot", min_app="1.1.0"):
    return {
        "app_id": app_id,
        "pack_version": version,
        "min_app_version": min_app,
        "created_at": "2026-07-01T00:00:00Z",
        "assets": {"prompt.nl2dsl.system": {"kind": "prompt", "body": body}},
    }


@pytest.fixture
def priv(tmp_path, monkeypatch):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    pub = tmp_path / "content_pub.pem"
    pub.write_bytes(
        key.public_key().public_bytes(
            serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
        )
    )
    monkeypatch.setenv("RST_CONTENT_PUBLIC_KEY_PATH", str(pub))
    monkeypatch.delenv("RST_CONTENT_PUBLIC_KEY", raising=False)
    monkeypatch.setenv("RST_CONTENT_DIR", str(tmp_path / "content"))
    content_store.reload()
    return key


def test_defaults_floor_when_no_pack(priv):
    assert content_store.active_version() is None
    assert content_store.get("prompt.nl2dsl.system", "DEFAULT") == "DEFAULT"


def test_apply_signed_pack_overrides(priv):
    st = content_store.apply(_sign(priv, _pack(body="HELLO")), actor="t")
    assert st["active_version"] == "2026-07-01.1"
    assert content_store.get("prompt.nl2dsl.system", "DEFAULT") == "HELLO"
    assert content_store.get("prompt.unknown", "DEFAULT") == "DEFAULT"  # missing asset → default


def test_tampered_pack_rejected(priv):
    token = _sign(priv, _pack())
    tampered = token[:-4] + ("AAAA" if token[-4:] != "AAAA" else "BBBB")
    with pytest.raises(SignedTokenError):
        content_store.verify_pack_token(tampered)


def test_unsigned_garbage_rejected(priv):
    with pytest.raises(SignedTokenError):
        content_store.verify_pack_token("not-a-token")


def test_wrong_app_rejected(priv):
    with pytest.raises(SignedTokenError):
        content_store.verify_pack_token(_sign(priv, _pack(app_id="other_app")))


def test_min_app_version_gate(priv):
    with pytest.raises(SignedTokenError):
        content_store.verify_pack_token(_sign(priv, _pack(min_app="99.0.0")))


@pytest.mark.parametrize("version", ["../../etc/x", "a/b", "2026..07", ".hidden", "v 1", "x\\y"])
def test_unsafe_pack_version_rejected(priv, version):
    # pack_version becomes a file name — a signed-but-sloppy value must not escape packs/.
    with pytest.raises(SignedTokenError, match="unsafe pack_version"):
        content_store.verify_pack_token(_sign(priv, _pack(version=version)))


def test_anti_rollback(priv):
    content_store.apply(_sign(priv, _pack(version="2026-07-02.1")), actor="t")
    with pytest.raises(SignedTokenError):
        content_store.apply(_sign(priv, _pack(version="2026-07-01.1")), actor="t")


def test_rollback_to_archived(priv):
    content_store.apply(_sign(priv, _pack(version="2026-07-01.1", body="V1")), actor="t")
    content_store.apply(_sign(priv, _pack(version="2026-07-02.1", body="V2")), actor="t")
    assert content_store.get("prompt.nl2dsl.system", "D") == "V2"
    content_store.rollback("2026-07-01.1", actor="t")
    assert content_store.active_version() == "2026-07-01.1"
    assert content_store.get("prompt.nl2dsl.system", "D") == "V1"


def test_compiled_build_ignores_key_overrides(priv, monkeypatch):
    """Production trusts only the built-in key: a self-signed pack is refused
    even with the attacker's key in RST_CONTENT_PUBLIC_KEY_PATH."""
    from backend import signed_token
    monkeypatch.setattr(signed_token, "KEY_OVERRIDE_ALLOWED", False)
    assert content_store._public_pems() == [signed_token.RELEASE_PUBLIC_KEY]
    with pytest.raises(SignedTokenError):
        content_store.verify_pack_token(_sign(priv, _pack()))


def test_license_key_does_not_vouch_for_content(priv, monkeypatch):
    """The license key lives on the license server; it must not sign updates."""
    key_path = os.environ["RST_CONTENT_PUBLIC_KEY_PATH"]
    monkeypatch.delenv("RST_CONTENT_PUBLIC_KEY_PATH")
    monkeypatch.setenv("RST_LICENSE_PUBLIC_KEY_PATH", key_path)
    with pytest.raises(SignedTokenError):
        content_store.verify_pack_token(_sign(priv, _pack()))


def _retire(monkeypatch, priv):
    """Make ``priv`` the retired key and a fresh, unrelated key the only trusted one."""
    monkeypatch.setattr(content_store, "_RETIRED_PACK_KEY", priv.public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo))
    monkeypatch.delenv("RST_CONTENT_PUBLIC_KEY_PATH")
    content_store.reload()


def test_pack_installed_before_the_key_change_stays_active(priv, monkeypatch):
    content_store.apply(_sign(priv, _pack(version="2026-07-01.1", body="V1")), actor="t")
    content_store.apply(_sign(priv, _pack(version="2026-07-02.1", body="V2")), actor="t")
    _retire(monkeypatch, priv)
    assert content_store.get("prompt.nl2dsl.system", "D") == "V2"
    content_store.rollback("2026-07-01.1", actor="t")
    assert content_store.get("prompt.nl2dsl.system", "D") == "V1"


def test_retired_key_cannot_sign_a_new_pack(priv, monkeypatch):
    _retire(monkeypatch, priv)
    token = _sign(priv, _pack())
    for install in (lambda: content_store.apply(token, actor="t"), lambda: content_store.store(token)):
        with pytest.raises(content_store.PackSignatureError):
            install()
    assert content_store.list_versions() == []


def test_retired_key_is_the_old_license_key():
    licensing = pytest.importorskip("backend.ee.licensing")
    assert content_store._RETIRED_PACK_KEY == licensing._PRODUCT_PUBLIC_KEY

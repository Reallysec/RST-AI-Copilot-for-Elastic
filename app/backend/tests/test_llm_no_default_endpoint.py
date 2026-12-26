# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""No built-in LLM endpoint: env mode without LLM_BASE_URL yields no provider.

The gateway used to fall back to Volcengine Ark when LLM_BASE_URL was unset,
sending prompts to a vendor the operator never chose.
"""
from backend import llm_router


def _env(monkeypatch, base_url):
    monkeypatch.setenv("LLM_API_KEY", "k")
    monkeypatch.setenv("LLM_MODEL", "m")
    if base_url is None:
        monkeypatch.delenv("LLM_BASE_URL", raising=False)
    else:
        monkeypatch.setenv("LLM_BASE_URL", base_url)


def test_unset_base_url_gives_no_provider(monkeypatch):
    _env(monkeypatch, None)
    assert llm_router._from_env().providers == []


def test_set_base_url_is_used(monkeypatch):
    _env(monkeypatch, "https://llm.example/v1")
    (p,) = llm_router._from_env().providers
    assert p.base_url == "https://llm.example/v1"

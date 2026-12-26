# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""Every route that accepts an index name must enforce the whitelist.

`_check_index()` is called by hand in ~15 places in main.py, and the same rule is
re-implemented in alerts_routes / alerts.ingest / agentic_investigate. Nothing
makes a new endpoint inherit it — the whole boundary holds because whoever adds
a route remembers to write one line. This test is that memory.

It reads each handler's own source: the check has to be visible at the route, not
buried behind a helper, because "is this endpoint guarded?" should be answerable
by looking at the endpoint.

Adding a route that takes an index and NOT calling `_check_index` fails here. If
the route genuinely does not need it, add it to `_EXEMPT` with the reason — an
explicit, reviewable line rather than a silent omission.
"""

from __future__ import annotations

import inspect

import pytest
from fastapi.routing import APIRoute
from pydantic import BaseModel

from backend.main import app

# (method, path) -> why this route may take an index name without checking it.
# Each entry is a claim a reviewer can verify; it is not a way to skip the rule.
_EXEMPT = {
    ("POST", "/api/feedback"):
        "`index` is recorded verbatim into the failed-cases YAML for prompt "
        "tuning. Nothing queries it, so the whitelist has no target.",
    ("GET", "/api/audit/events"):
        "`target_index` is a filter *value* matched against the audit records' "
        "`index.keyword`; the searched index is always the fixed audit index. "
        "Admin-only.",
}

# Either spelling of the rule counts — main.py wraps it, the routers inline it.
_ENFORCERS = ("_check_index", "is_allowed")


def _enforces_whitelist(endpoint) -> bool:
    return any(e in inspect.getsource(endpoint) for e in _ENFORCERS)


def _index_params(endpoint) -> list[str]:
    """Names by which this handler receives an index: `index`, `*_index`, and
    the same fields on any Pydantic body model it takes."""
    found: list[str] = []

    def _consider(name: str) -> None:
        if name == "index" or name.endswith("_index"):
            found.append(name)

    # eval_str resolves annotations that are still strings — under PEP 563/649 a
    # module with `from __future__ import annotations` hands back `"ExecuteRequest"`,
    # not the class, and every body model would silently look like a non-model.
    try:
        sig = inspect.signature(endpoint, eval_str=True)
    except (NameError, TypeError):  # unresolvable annotation — inspect names only
        sig = inspect.signature(endpoint)

    for name, param in sig.parameters.items():
        _consider(name)
        ann = param.annotation
        if inspect.isclass(ann) and issubclass(ann, BaseModel):
            for field in ann.model_fields:
                _consider(field)
    return found


def _routes_taking_an_index():
    for route in app.routes:
        if not isinstance(route, APIRoute):
            continue
        params = _index_params(route.endpoint)
        if not params:
            continue
        for method in sorted(route.methods - {"HEAD", "OPTIONS"}):
            yield method, route.path, route.endpoint, params


@pytest.mark.parametrize(
    "method,path,endpoint,params",
    list(_routes_taking_an_index()),
    ids=lambda v: v if isinstance(v, str) else "",
)
def test_route_taking_an_index_enforces_the_whitelist(method, path, endpoint, params):
    if (method, path) in _EXEMPT:
        pytest.skip(f"exempt: {_EXEMPT[(method, path)]}")
    assert _enforces_whitelist(endpoint), (
        f"{method} {path} accepts {params} but never calls _check_index(). "
        "An unchecked index reaches Elasticsearch, so RST_INDEX_WHITELIST does "
        "not apply to this route — a caller could name `.security-*` or any "
        "other index the gateway can reach. Add `_check_index(...)`, or add the "
        "route to _EXEMPT in this file with the reason it needs no check."
    )


def test_exempt_list_has_no_stale_entries():
    """A route deleted or renamed must not leave a permanent hole behind."""
    live = {(m, p) for m, p, _, _ in _routes_taking_an_index()}
    stale = set(_EXEMPT) - live
    assert not stale, f"_EXEMPT names routes that no longer take an index: {sorted(stale)}"


def test_the_check_itself_is_reachable():
    """Guards the guard: if `_check_index` is renamed, every assertion above
    would keep passing against a substring that no longer means anything."""
    from backend import main

    assert callable(main._check_index)


def test_a_handler_without_the_check_is_rejected():
    """The detector must actually detect. Without this, `_enforces_whitelist`
    could be silently broken (a renamed enforcer, a getsource that returns the
    decorator instead of the body) and every route above would still pass."""

    async def guarded(req):
        _check_index(req.index)  # noqa: F821 — never called, only read as source
        return await execute_search(req.index, req.dsl)  # noqa: F821

    async def unguarded(req):
        return await execute_search(req.index, req.dsl)  # noqa: F821

    assert _enforces_whitelist(guarded)
    assert not _enforces_whitelist(unguarded)


class _SampleBody(BaseModel):
    """Module level on purpose: `eval_str` resolves annotations against the
    function's globals, exactly as it must for the real schemas.py models."""

    question: str
    source_index: str


async def _sample_handler(req: _SampleBody):
    ...


def test_an_index_named_field_is_seen_through_a_body_model():
    """Route params are easy to spot; a `*_index` field buried in a Pydantic
    body model is the case that would actually slip past a human reviewer.
    This file uses `from __future__ import annotations`, so the annotation here
    reaches `_index_params` as the string "_SampleBody" — the same shape the
    real handlers have, and the shape that made the first draft of the detector
    return nothing at all."""
    assert _index_params(_sample_handler) == ["source_index"]

# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""Outbox under concurrency: two replicas racing for one delivery.

The scenario these cover is the one that actually happens in production: a
sender overruns its lease (a Feishu webhook that hangs past _CLAIM_LEASE_S),
another replica reclaims and delivers the job, and then the first sender wakes
up and writes its outcome. Every terminal write must be guarded by the claim's
version, or the slow sender resurrects a delivery that already succeeded.

ES is modelled with real optimistic-concurrency semantics (seq_no /
primary_term + ConflictError) rather than a write-anything stub — a stub that
accepts every write cannot express the bug.
"""
import asyncio
import sys
from pathlib import Path

import pytest
from elasticsearch import ConflictError

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from backend.notify import outbox  # noqa: E402


class _VersionedES:
    """Single document with ES's compare-and-swap contract."""

    def __init__(self, doc):
        self.doc = dict(doc)
        self.seq_no = 0
        self.primary_term = 1
        self.writes = 0
        self.conflicts = 0

    async def index(self, *, document, if_seq_no=None, if_primary_term=None, **_):
        if if_seq_no is not None and (
            if_seq_no != self.seq_no or if_primary_term != self.primary_term
        ):
            self.conflicts += 1
            raise ConflictError("version_conflict_engine_exception")
        self.doc = dict(document)
        self.seq_no += 1
        self.writes += 1
        return {"_seq_no": self.seq_no, "_primary_term": self.primary_term}

    def hit(self):
        """What a _due_jobs search would hand a replica right now."""
        return {"_id": "d1", "_source": dict(self.doc),
                "_seq_no": self.seq_no, "_primary_term": self.primary_term}


@pytest.fixture
def es(monkeypatch):
    store = _VersionedES({"status": "queued", "attempts": 0, "max_attempts": 6,
                          "next_attempt_at": "2026-01-01T00:00:00+00:00"})
    monkeypatch.setattr(outbox, "get_es", lambda: store)
    return store


def test_claim_refreshes_the_version_it_hands_on(es):
    """_finish can only be CAS-guarded if _claim reports the version it wrote."""
    hit = es.hit()
    assert asyncio.run(outbox._claim(hit)) is True
    assert hit["_seq_no"] == es.seq_no, "claim must carry its post-write version forward"


def test_second_replica_cannot_claim_the_same_job(es):
    """Two replicas see the same due job; exactly one may take it."""
    a, b = es.hit(), es.hit()
    assert asyncio.run(outbox._claim(a)) is True
    assert asyncio.run(outbox._claim(b)) is False
    assert es.doc["status"] == "sending"


def test_lease_overrun_sender_cannot_resurrect_a_delivered_job(es):
    """The production race, start to finish.

    A claims → A's webhook hangs → lease expires → B reclaims → B delivers
    → A finally times out and reports failure. A's write must be rejected:
    otherwise `sent` flips back to `failed`, next_attempt_at is rescheduled,
    and the alert goes out to the Feishu group a second time.
    """
    a = es.hit()
    assert asyncio.run(outbox._claim(a)) is True
    ver_a = {"seq_no": a["_seq_no"], "primary_term": a["_primary_term"]}

    # Lease expires; B reclaims the stale `sending` job and delivers it.
    b = es.hit()
    assert asyncio.run(outbox._claim(b)) is True
    asyncio.run(outbox._finish("d1", b["_source"], ok=True,
                               seq_no=b["_seq_no"], primary_term=b["_primary_term"]))
    assert es.doc["status"] == "sent"

    # A wakes up and reports its (now irrelevant) failure.
    asyncio.run(outbox._finish("d1", a["_source"], ok=False,
                               error="read timeout", retryable=True, **ver_a))

    assert es.doc["status"] == "sent", "a lost-lease sender overwrote a completed delivery"
    assert "next_attempt_at" not in es.doc or es.doc.get("status") == "sent"
    assert es.conflicts == 1, "A's stale write should have been rejected by CAS"


def test_shutdown_midsend_release_also_respects_the_claim(es):
    """The BaseException path releases the claim; it must be guarded too —
    shutdown is exactly when another replica is taking over."""
    a = es.hit()
    assert asyncio.run(outbox._claim(a)) is True
    ver_a = {"seq_no": a["_seq_no"], "primary_term": a["_primary_term"]}

    b = es.hit()
    assert asyncio.run(outbox._claim(b)) is True
    asyncio.run(outbox._finish("d1", b["_source"], ok=True,
                               seq_no=b["_seq_no"], primary_term=b["_primary_term"]))

    asyncio.run(outbox._finish("d1", a["_source"], ok=False,
                               error="gateway shutdown mid-send", retryable=True, **ver_a))
    assert es.doc["status"] == "sent"


def test_unguarded_finish_is_what_resurrected_deliveries(es):
    """Pins the bug itself, so the guard can't be quietly removed later.

    Calling _finish without a version is exactly the old behaviour — a blind
    overwrite. Reproduce the same race that way and the completed delivery is
    resurrected. If someone drops the seq_no plumbing, the tests above go green
    again on their own; this one records what that costs.
    """
    a = es.hit()
    assert asyncio.run(outbox._claim(a)) is True

    b = es.hit()
    assert asyncio.run(outbox._claim(b)) is True
    asyncio.run(outbox._finish("d1", b["_source"], ok=True,
                               seq_no=b["_seq_no"], primary_term=b["_primary_term"]))
    assert es.doc["status"] == "sent"

    # No seq_no → no CAS → the stale sender wins.
    asyncio.run(outbox._finish("d1", a["_source"], ok=False,
                               error="read timeout", retryable=True))

    assert es.doc["status"] == "failed"          # `sent` destroyed
    assert es.doc["next_attempt_at"]             # and rescheduled → sent twice
    assert es.conflicts == 0                     # nothing stopped it


def test_uncontended_finish_still_writes(es):
    """The guard must not break the ordinary single-replica path."""
    a = es.hit()
    assert asyncio.run(outbox._claim(a)) is True
    asyncio.run(outbox._finish("d1", a["_source"], ok=True,
                               seq_no=a["_seq_no"], primary_term=a["_primary_term"]))
    assert es.doc["status"] == "sent"
    assert es.conflicts == 0

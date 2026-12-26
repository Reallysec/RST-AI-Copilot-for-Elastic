# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""Bundled baseline rules follow the UI language; zh stays canonical.

English UI reads `<field>_en`, custom rules show as entered, edits from the
English UI never overwrite the zh text, and old deployments get the English
twins backfilled without touching anything a customer changed.
"""
import pytest

from backend import output_lang
from backend.baseline import operators, store
from backend.baseline.schema import Rule

PACK = store._pack_by_id()
KRN1 = PACK["NB-KRN-001"]


def _lang(monkeypatch, lang):
    monkeypatch.setattr(output_lang, "current", lambda: lang)


def _bundled_doc(**over):
    doc = {k: v for k, v in KRN1.items()}
    doc.update(over)
    return doc


class _Resp:
    def __init__(self, body):
        self.body = body


# ---- read side -----------------------------------------------------------

def test_rule_shows_english_in_en_and_zh_in_zh(monkeypatch):
    doc = _bundled_doc()
    _lang(monkeypatch, "en")
    en = store.localize_rule(doc)
    assert en["title"] == KRN1["title_en"]
    assert en["category"] == "Kernel network parameters"
    assert en["standard_refs"][0] == "MLPS 2.0-Level 3-8.1.3.1 Access control"
    assert en["remediation_template"] == KRN1["remediation_template_en"]
    _lang(monkeypatch, "zh")
    assert store.localize_rule(doc)["title"] == KRN1["title"]


def test_custom_rule_displays_as_entered(monkeypatch):
    _lang(monkeypatch, "en")
    doc = {"rule_id": "MY-1", "title": "我的规则", "category": "自定义"}
    assert store.localize_rule(doc) == doc


def test_result_translated_only_while_it_matches_the_bundled_text(monkeypatch):
    _lang(monkeypatch, "en")
    res = {"rule_id": "NB-KRN-001", "title": KRN1["title"], "category": KRN1["category"],
           "standard_refs": KRN1["standard_refs"], "remediation": KRN1["remediation_template"]}
    out = store.localize_result(res)
    assert out["title"] == KRN1["title_en"]
    assert out["remediation"] == KRN1["remediation_template_en"]
    assert out["standard_refs"] == KRN1["standard_refs_en"]
    edited = {**res, "title": "客户改过的标题", "remediation": ""}
    out = store.localize_result(edited)
    assert out["title"] == "客户改过的标题"
    assert out["remediation"] == ""  # pass results carry no remediation


def test_actual_summary_follows_language(monkeypatch):
    _lang(monkeypatch, "en")
    assert operators.summarize_actual({"operator": "expect_empty"}, [{}, {}]) == "2 rows"
    judge = {"operator": "equals", "field": "v"}
    assert operators.summarize_actual(judge, []) == "v=<missing>"


# ---- write side ----------------------------------------------------------

def test_edit_from_english_ui_writes_the_english_twin_only():
    existing = _bundled_doc()
    typed = {**existing, "title": "Disable IP forwarding", "severity": "high"}
    for k in ("title_en", "category_en", "standard_refs_en", "remediation_template_en"):
        typed.pop(k)
    typed["category"] = existing["category_en"]
    typed["standard_refs"] = existing["standard_refs_en"]
    typed["remediation_template"] = existing["remediation_template_en"]
    out = store.merge_translations(typed, existing, "en")
    assert out["title"] == existing["title"], "zh canonical must survive"
    assert out["title_en"] == "Disable IP forwarding"
    assert out["category"] == existing["category"]
    assert out["category_en"] == existing["category_en"]
    assert out["severity"] == "high"


def test_edit_from_chinese_ui_drops_only_the_stale_twin():
    existing = _bundled_doc()
    typed = {k: v for k, v in existing.items() if not k.endswith("_en")}
    typed["title"] = "改过的标题"
    out = store.merge_translations(typed, existing, "zh")
    assert out["title"] == "改过的标题"
    assert "title_en" not in out, "stale English would hide the edit"
    assert out["category_en"] == existing["category_en"]


def test_custom_rule_is_stored_as_typed_in_either_language():
    doc = {"rule_id": "MY-1", "title": "My rule", "category": "custom"}
    assert store.merge_translations(doc, {}, "en") == doc
    assert store.merge_translations(doc, {"title": "old"}, "en") == doc


@pytest.mark.asyncio
async def test_upsert_from_english_ui_keeps_zh(monkeypatch):
    written = {}

    class ES:
        async def get(self, index, id):
            return _Resp({"_source": _bundled_doc()})

        async def index(self, index, id, document, refresh):
            written.update(document)

    monkeypatch.setattr(store, "get_es", lambda: ES())
    _lang(monkeypatch, "en")
    rule = Rule.from_dict({**_bundled_doc(), "title": "Edited in English"})
    await store.upsert_rule(rule)
    assert written["title"] == KRN1["title"]
    assert written["title_en"] == "Edited in English"


@pytest.mark.asyncio
async def test_upsert_of_a_new_rule_does_not_need_an_existing_doc(monkeypatch):
    from elasticsearch import NotFoundError

    written = {}

    class ES:
        async def get(self, index, id):
            raise NotFoundError("not found", meta=None, body={})

        async def index(self, index, id, document, refresh):
            written.update(document)

    monkeypatch.setattr(store, "get_es", lambda: ES())
    _lang(monkeypatch, "en")
    rule = Rule.from_dict({"rule_id": "MY-100", "title": "Mine", "category": "c",
                           "platform": "linux", "judge": {"operator": "manual_review"}})
    await store.upsert_rule(rule)
    assert written["title"] == "Mine" and "title_en" not in written


# ---- backfill ------------------------------------------------------------

class BackfillES:
    def __init__(self, docs, exists=True):
        self.docs, self.ops = docs, None

        class _Indices:
            async def exists(self, index):
                return exists

        self.indices = _Indices()

    async def mget(self, index, ids):
        return _Resp({"docs": [
            {"_id": i, "found": i in self.docs, **({"_source": self.docs[i]} if i in self.docs else {})}
            for i in ids]})

    async def bulk(self, operations, refresh=False):
        self.ops = operations
        return _Resp({"items": [{"update": {"status": 200}}] * (len(operations) // 2)})


def _zh_only(rid):
    return {k: v for k, v in PACK[rid].items() if not k.endswith("_en")}


@pytest.mark.asyncio
async def test_backfill_adds_only_the_english_fields(monkeypatch):
    edited = {**_zh_only("NB-KRN-002"), "title": "客户改过", "enabled": False}
    e = BackfillES({"NB-KRN-001": _zh_only("NB-KRN-001"), "NB-KRN-002": edited,
                    "NB-SSH-001": {**PACK["NB-SSH-001"]}})  # already translated
    monkeypatch.setattr(store, "get_es", lambda: e)
    assert await store.backfill_bundled_translations() == 2
    updates = dict(zip([op["update"]["_id"] for op in e.ops[0::2]],
                       [op["doc"] for op in e.ops[1::2]]))
    assert set(updates) == {"NB-KRN-001", "NB-KRN-002"}, "deleted rules are not recreated"
    assert all(set(d) <= {"title_en", "category_en", "standard_refs_en",
                          "remediation_template_en"} for d in updates.values())
    assert updates["NB-KRN-001"]["title_en"] == KRN1["title_en"]
    assert "title_en" not in updates["NB-KRN-002"], "a customer's zh edit keeps showing"
    assert updates["NB-KRN-002"]["category_en"]


@pytest.mark.asyncio
async def test_backfill_is_best_effort(monkeypatch):
    class Boom:
        class indices:
            @staticmethod
            async def exists(index):
                raise RuntimeError("ES is down")

    monkeypatch.setattr(store, "get_es", lambda: Boom())
    assert await store.backfill_bundled_translations() == 0
    monkeypatch.setattr(store, "get_es", lambda: BackfillES({}, exists=False))
    assert await store.backfill_bundled_translations() == 0


def test_rules_mapping_accepts_the_english_fields():
    from backend.baseline.indices import RULES_MAPPING

    props = RULES_MAPPING["mappings"]["properties"]
    for f in ("title_en", "category_en", "standard_refs_en", "remediation_template_en"):
        assert f in props

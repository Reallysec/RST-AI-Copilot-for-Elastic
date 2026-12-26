# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""Generic subject keys are masked by their real field (subject_field).

Normalized alerts and triage clusters carry the subject as `subject_value` /
`other_subjects`; a plain username there used to reach the LLM unmasked
(alert summary, triage scoring).
"""
from backend.alerts.summarize import _payload
from backend.field_masking import mask_doc
from backend.triage import _cluster_to_llm_payload


def test_username_subject_masked_in_cloud(monkeypatch):
    monkeypatch.setenv("RST_MASKING_MODE", "cloud")
    out = mask_doc({"subject_field": "user.name", "subject_value": "alice.wong",
                    "other_subjects": ["bob.lee", "carol"]})
    assert out["subject_field"] == "user.name"
    assert out["subject_value"] != "alice.wong"
    assert "bob.lee" not in out["other_subjects"] and "carol" not in out["other_subjects"]


def test_subject_passthrough_in_airgapped(monkeypatch):
    monkeypatch.setenv("RST_MASKING_MODE", "airgapped")
    out = mask_doc({"subject_field": "user.name", "subject_value": "alice.wong"})
    assert out["subject_value"] == "alice.wong"


def test_summary_prompt_masks_username_subject(monkeypatch):
    monkeypatch.setenv("RST_MASKING_MODE", "cloud")
    p = _payload({"rule_name": "r", "severity": "high",
                  "subject_field": "user.name", "subject_value": "alice.wong", "raw": {}})
    assert "alice.wong" not in p["subject"]


def test_triage_prompt_masks_subjects(monkeypatch):
    monkeypatch.setenv("RST_MASKING_MODE", "cloud")
    p = _cluster_to_llm_payload({
        "cluster_id": "c1", "count": 3, "rule_id": "r",
        "subject_field": "user.name", "subject_value": "alice.wong",
        "_subjects": {"alice.wong", "bob.lee"}, "_latest_src": {},
    })
    assert p["cluster_id"] == "c1"
    assert p["subject_value"] != "alice.wong"
    assert "bob.lee" not in p["other_subjects"]

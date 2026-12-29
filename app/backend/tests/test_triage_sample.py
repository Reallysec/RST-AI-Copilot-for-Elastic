# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""One long value must not push the evidence out of the alert sample sent to the model."""
import json

import pytest

from backend import prompts, triage

ALERT = {
    "user_agent": {"original": "x"}, "file": {"name": "x"},
    "rule": {"description": "rundll32.exe wrote a memory dump of lsass.exe"},
    "host": {"name": "WS-HR-02"}, "process": {"command_line": "rundll32.exe comsvcs.dll MiniDump"},
}


def test_a_short_alert_is_sent_unchanged():
    assert json.loads(triage._sample_json(ALERT)) == ALERT


@pytest.mark.parametrize("pad", [1500, 20_000, 500_000])
def test_a_padded_field_does_not_hide_the_others(pad):
    doc = {**ALERT, "user_agent": {"original": "A" * pad + " TAIL"}, "file": {"name": "B" * pad}}
    out = triage._sample_json(doc)
    assert len(out) <= triage._SAMPLE_CHARS
    for evidence in ("memory dump of lsass", "WS-HR-02", "MiniDump", "TAIL", "chars omitted"):
        assert evidence in out


def test_rule_metadata_goes_first_when_there_is_no_room():
    doc = {"kibana.alert.rule.parameters": {f"p{i}": "v" * 60 for i in range(60)},
           "kibana.alert.rule.name": "LSASS dump", **ALERT}
    out = json.loads(triage._sample_json(doc))
    assert len(json.dumps(out)) <= triage._SAMPLE_CHARS and out["_fields_omitted"] > 0
    assert out["host.name"] == "WS-HR-02" and out["kibana.alert.rule.name"] == "LSASS dump"


def test_verdict_prompts_say_a_logged_approval_is_not_evidence():
    assert prompts._CLAIM_RULE in prompts.build_triage_prompt([])
    assert prompts._CLAIM_RULE in prompts.build_investigate_prompt({}, [], "logs-*")

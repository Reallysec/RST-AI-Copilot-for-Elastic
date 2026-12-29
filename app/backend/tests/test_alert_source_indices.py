# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""An alert may name the indices to search, so every name passes the request gate."""
import pytest

from backend import index_whitelist, investigate

ALERTS = ".alerts-security.alerts-default"
# Field layout as written by Kibana 8.15.3.
KIBANA_ALERT = {
    "@timestamp": "2026-12-29T16:14:00.865Z",
    "kibana.alert.original_time": "2026-12-29T15:26:54.627Z",
    "kibana.alert.ancestors": [
        {"id": "x", "type": "event", "index": ".ds-logs-endpoint.lab-default-2026.12.29-000001", "depth": 0}],
    "kibana.alert.rule.parameters": {"index": ["logs-*", "winlogbeat-*", "-*elastic-cloud-logs-*"]},
    "kibana.alert.rule.indices": ["logs-*", "winlogbeat-*", "-*elastic-cloud-logs-*"],
}


@pytest.fixture(autouse=True)
def _whitelist(monkeypatch):
    def use(patterns):
        monkeypatch.setattr(index_whitelist, "_singleton", index_whitelist.IndexWhitelist(patterns))
    use([])
    return use


def test_kibana_alert():
    assert investigate._source_indices(KIBANA_ALERT, ALERTS) == ["logs-*", "winlogbeat-*", "logs-endpoint.lab-default"]
    assert investigate._source_indices(KIBANA_ALERT, ".internal.alerts-security.alerts-default-000001")


def test_a_log_index_is_searched_as_it_is():
    assert investigate._source_indices(KIBANA_ALERT, "logs-*") == []


def test_the_whitelist_applies(_whitelist):
    _whitelist([".alerts-*", "winlogbeat-*"])
    assert investigate._source_indices(KIBANA_ALERT, ALERTS) == ["winlogbeat-*"]


@pytest.mark.parametrize("name", [
    ".rst_copilot_userstate", ".rst_copilot_*", "*", "_all", "", "  ", "*:x", "logs-*::data,.rst_copilot_audit",
    "logs-a,.rst_copilot_userstate", ".ds-.rst_copilot_audit-2026.12.29-000001", "<.rst_copilot_audit>", None, 7, {},
])
def test_a_planted_name_cannot_reach_the_products_own_indices(name):
    alert = {"kibana.alert.rule.parameters": {"index": [name]}, "kibana.alert.ancestors": [{"index": name}]}
    assert investigate._source_indices(alert, ALERTS) == []


def test_the_window_is_around_the_event_not_the_rule_run():
    assert investigate._time_bounds(KIBANA_ALERT, 30)["gte"].startswith("2026-12-29T14:56:54")


def test_a_doubly_wrapped_action_list_is_unwrapped():
    out = investigate._normalize({"recommended_actions": [["isolate the host", "reset the password"], "call the owner"]}, 0)
    assert out["recommended_actions"] == ["isolate the host", "reset the password", "call the owner"]

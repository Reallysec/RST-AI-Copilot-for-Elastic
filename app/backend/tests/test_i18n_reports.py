# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""Report headings and labels follow the UI language at render time (see output_lang)."""
import contextvars

from backend import output_lang, report_agg, report_render

CTX = {
    "alerts": {"total": 3, "severity": [{"severity": "high", "count": 3, "pct": 100}],
               "top_entities": [], "degraded": None},
    "analysis": {"total": 1},
    "baseline": {"degraded": "boom"},
}


def _render_in(lang, fn):
    def run():
        output_lang.set_for_request(lang)
        return fn()

    return contextvars.Context().run(run)


def test_ops_report_sections_in_english():
    md = "\n".join(_render_in("en", lambda: report_render._section_exec(CTX)
                              + report_render._section_baseline(CTX)))
    assert "## 1. Executive summary" in md
    assert "- **Total alerts**: 3" in md
    assert "## 7. Baseline compliance" in md
    assert "do not reflect reality" in md
    assert not any("一" <= ch <= "鿿" for ch in md)


def test_ops_report_sections_in_chinese():
    md = "\n".join(_render_in("zh", lambda: report_render._section_exec(CTX)))
    assert "## 一、高管摘要" in md
    assert "- **告警总数**：3" in md


def test_degraded_source_label_follows_language():
    en = _render_in("en", lambda: report_agg.collect_degraded(CTX))
    zh = _render_in("zh", lambda: report_agg.collect_degraded(CTX))
    assert en == [{"source": "baseline", "label": "Baseline compliance", "reason": "boom"}]
    assert zh[0]["label"] == "基线合规"

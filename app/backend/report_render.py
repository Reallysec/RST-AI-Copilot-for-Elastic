# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""Rendering helpers for the security operations report: ASCII sparkline and
per-period histogram bucket sizing. Pure functions, no I/O."""

from __future__ import annotations

from . import output_lang, report_agg

_BLOCKS = "▁▂▃▄▅▆▇█"

_INTERVALS = {"daily": "1h", "weekly": "1d", "monthly": "1d"}


def bucket_interval(period: str) -> str:
    return _INTERVALS.get(period, "1d")


def sparkline(counts: list[int]) -> str:
    if not counts:
        return ""
    hi = max(counts)
    if hi <= 0:
        return _BLOCKS[0] * len(counts)
    out = []
    for c in counts:
        idx = int(round((c / hi) * (len(_BLOCKS) - 1)))
        out.append(_BLOCKS[max(0, min(idx, len(_BLOCKS) - 1))])
    return "".join(out)


def _kpi(label: str, value) -> str:
    return f"- **{label}**{output_lang.t('：', ': ')}{value}"


def _degraded_note(src: dict) -> list[str] | None:
    """Per-section marker for a source whose zeros are placeholders, not data.
    Returns None when the section's numbers are real."""
    reason = (src or {}).get("degraded")
    if not reason:
        return None
    return [output_lang.t(f"> ⚠️ 本节数据获取失败，下方数字**不代表真实情况**：{reason}",
                          f"> ⚠️ Data for this section could not be fetched; the numbers below "
                          f"**do not reflect reality**: {reason}"), ""]


def _section_exec(ctx: dict) -> list[str]:
    a = ctx["alerts"]
    an = ctx["analysis"]
    sev = {r["severity"]: r["count"] for r in a["severity"]}
    high = sev.get("critical", 0) + sev.get("high", 0)
    entities = len(a["top_entities"])
    return [
        output_lang.t("## 一、高管摘要", "## 1. Executive summary"), "",
        _kpi(output_lang.t("告警总数", "Total alerts"), f"{a['total']:,}"),
        _kpi(output_lang.t("严重 + 高危", "Critical + high"), f"{high:,}"),
        _kpi(output_lang.t("受影响实体(Top)", "Affected entities (top)"), entities),
        _kpi(output_lang.t("本周期已分析/分诊", "Analyzed / triaged this period"), an["total"]),
        "",
    ]


def _section_alerts(ctx: dict) -> list[str]:
    a = ctx["alerts"]
    lines = [output_lang.t("## 二、告警态势", "## 2. Alert posture"), ""]
    note = _degraded_note(a)
    if note:
        return lines + note
    if a["total"] == 0:
        lines += [output_lang.t("_本周期无告警数据。_", "_No alert data for this period._"), ""]
        return lines
    spark = sparkline([b["count"] for b in a["timeline"]])
    lines += [
        _kpi(output_lang.t("总量", "Total"), f"{a['total']:,}"),
        _kpi(output_lang.t("来源", "Source"), f"poll {a['by_origin']['poll']:,} · webhook {a['by_origin']['webhook']:,}"),
        _kpi(output_lang.t("时间序列", "Timeline"), f"`{spark}`" if spark else "—"),
        "",
    ]
    return lines


def _bar(pct: float, width: int = 10) -> str:
    filled = int(round(pct / 100 * width))
    return "█" * filled + "·" * (width - filled)


def _section_severity(ctx: dict) -> list[str]:
    a = ctx["alerts"]
    lines = [output_lang.t("## 三、严重度分布", "## 3. Severity mix"), ""]
    note = _degraded_note(a)
    if note:
        return lines + note
    if a["total"] == 0:
        lines += [output_lang.t("_本周期无告警数据。_", "_No alert data for this period._"), ""]
        return lines
    lines += [output_lang.t("| 严重度 | 数量 | 占比 | |", "| Severity | Count | Share | |"), "|---|---:|---:|---|"]
    for r in a["severity"]:
        lines.append(f"| {r['severity']} | {r['count']:,} | {r['pct']}% | `{_bar(r['pct'])}` |")
    lines.append("")
    return lines


def _section_rules(ctx: dict) -> list[str]:
    rules = ctx["alerts"]["top_rules"]
    lines = [output_lang.t("## 四、Top 检测规则", "## 4. Top detection rules"), ""]
    note = _degraded_note(ctx["alerts"])
    if note:
        return lines + note
    if not rules:
        lines += [output_lang.t("_本周期无告警数据。_", "_No alert data for this period._"), ""]
        return lines
    lines += [output_lang.t("| 规则 | 告警数 | 主要严重度 |", "| Rule | Alerts | Main severity |"), "|---|---:|---|"]
    for r in rules:
        name = str(r["rule_name"]).replace("|", "\\|")
        lines.append(f"| {name} | {r['count']:,} | {r['severity'] or '—'} |")
    lines.append("")
    return lines


def _section_entities(ctx: dict) -> list[str]:
    ents = ctx["alerts"]["top_entities"]
    lines = [output_lang.t("## 五、Top 受影响实体", "## 5. Top affected entities"), ""]
    note = _degraded_note(ctx["alerts"])
    if note:
        return lines + note
    if not ents:
        lines += [output_lang.t("_无受影响实体数据。_", "_No affected entity data._"), ""]
        return lines
    lines += [output_lang.t("| 实体 | 类型 | 告警数 | 资产/业务名 | 关键度 |",
                            "| Entity | Type | Alerts | Asset / business name | Criticality |"),
              "|---|---|---:|---|---|"]
    for e in ents:
        val = str(e["value"]).replace("|", "\\|")
        lines.append(
            f"| `{val}` | {e.get('field') or '—'} | {e['count']:,} | "
            f"{e.get('business_name') or '—'} | {e.get('criticality') or '—'} |")
    lines.append("")
    return lines


def _section_analysis(ctx: dict) -> list[str]:
    an = ctx["analysis"]
    lines = [output_lang.t("## 六、分析活动(闭环代理)", "## 6. Analysis activity (closure proxy)"), "",
             output_lang.t("> 以下为分析/分诊活动的**代理指标**,反映本周期处置投入,不代表真实处置闭环。",
                           "> The figures below are **proxy metrics** for analysis/triage activity: they show "
                           "the handling effort in this period, not actual case closure."), ""]
    note = _degraded_note(an)
    if note:
        return lines + note
    if an["total"] == 0:
        lines += [output_lang.t("_本周期无分析记录。_", "_No analysis records for this period._"), ""]
        return lines
    lines += [
        _kpi(output_lang.t("分析/分诊记录", "Analysis / triage records"), output_lang.t(
            f"{an['total']:,}(分诊 {an['by_kind']['triage']} · 调查 {an['by_kind']['investigation']})",
            f"{an['total']:,} (triage {an['by_kind']['triage']} · investigation {an['by_kind']['investigation']})")),
        _kpi(output_lang.t("高危已调查占比", "High-severity investigated"), f"{an['high_ratio'] * 100:.0f}%"),
        "",
    ]
    if an["top_topics"]:
        lines.append(output_lang.t("**Top 调查主题**：", "**Top investigation topics**:"))
        lines += [f"- {t}" for t in an["top_topics"]]
        lines.append("")
    return lines


def _section_baseline(ctx: dict) -> list[str]:
    b = ctx["baseline"]
    lines = [output_lang.t("## 七、基线合规", "## 7. Baseline compliance"), ""]
    note = _degraded_note(b)
    if note:
        return lines + note
    if b["run_at"] is None:
        lines += [output_lang.t("_暂无基线巡检数据。_", "_No baseline sweep data yet._"), ""]
        return lines
    rate = "—" if b["pass_rate"] is None else f"{b['pass_rate']}%"
    lines += [
        _kpi(output_lang.t("最近巡检", "Last sweep"), b["run_at"]),
        _kpi(output_lang.t("达标率", "Pass rate"), rate),
        _kpi(output_lang.t("判定分布", "Verdicts"), " / ".join(f"{k}:{v}" for k, v in b["by_verdict"].items()) or "—"),
        "",
    ]
    if b["top_fails"]:
        lines += [output_lang.t("**Top 不合规**：", "**Top failures**:"), "",
                  output_lang.t("| 规则 | 主机 | 严重度 |", "| Rule | Host | Severity |"), "|---|---|---|"]
        for f in b["top_fails"]:
            lines.append(f"| `{f.get('rule_id') or '—'}` | `{f.get('host') or '—'}` | {f.get('severity') or '—'} |")
        lines.append("")
    return lines


def _section_appendix(ctx: dict) -> list[str]:
    au = ctx["audit"]
    lines = [output_lang.t("## 附录 · AI 用量与系统健康", "## Appendix · AI usage and system health"), ""]
    note = _degraded_note(au)
    if note:
        return lines + note
    lines += [_kpi(output_lang.t("AI 总调用", "Total AI calls"), f"{au.get('total', 0):,}"),
              _kpi(output_lang.t("成功率", "Success rate"), f"{au.get('success_rate', 0.0) * 100:.1f}%"),
              ""]
    if au.get("by_action"):
        lines += [output_lang.t("| action | 次数 |", "| action | Count |"), "|---|---:|"]
        for r in au["by_action"]:
            lines.append(f"| `{r['action']}` | {r['count']:,} |")
        lines.append("")
    return lines


def assemble_markdown(ctx: dict) -> str:
    md: list[str] = [
        output_lang.t(f"# {ctx['label']}安全运营报告", f"# Security operations report — {ctx['label']}"), "",
        _kpi(output_lang.t("生成时间", "Generated at"), ctx['generated_at']),
        _kpi(output_lang.t("周期", "Period"), f"{ctx['label']} ({ctx['start_at']} → {ctx['end_at']})"),
        _kpi("License", f"`{ctx.get('license_status')}`"),
        "",
    ]
    degraded = report_agg.collect_degraded(ctx)
    if degraded:
        # Up top, not buried: the exec summary right below is built from the same
        # placeholder zeros, and a reader who stops after 高管摘要 must still see it.
        md += [output_lang.t("> ⚠️ **本报告数据不完整。** 以下数据源获取失败，相关章节的数字为占位零值，"
                             "不代表真实情况：",
                             "> ⚠️ **This report is incomplete.** The data sources below could not be fetched; "
                             "numbers in the affected sections are placeholder zeros and do not reflect reality:"),
               ""]
        md += [f">   - {d['label']}{output_lang.t('：', ': ')}{d['reason']}" for d in degraded]
        md += [""]
    md += _section_exec(ctx)
    md += _section_alerts(ctx)
    md += _section_severity(ctx)
    md += _section_rules(ctx)
    md += _section_entities(ctx)
    md += _section_analysis(ctx)
    md += _section_baseline(ctx)
    md += _section_appendix(ctx)
    md += ["---", output_lang.t("_由 RST AI Copilot for Elastic 自动生成。请人工复核后再分发。_",
                                "_Generated automatically by RST AI Copilot for Elastic. Review before distributing._")]
    return "\n".join(md)

# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""中立投递事件 —— 生产者产它，渠道渲染它。

原来报告调度器和告警摄取直接产飞书卡片。接第二个平台时第一个炸的就是这里：钉钉
的 markdown、企业微信的 markdown、邮件的 HTML 谁也不认飞书的 card schema，而卡片
是在生产者那儿拼好的，等于每加一个渠道就要回去改一次生产者。

现在生产者只回答「发生了什么」：标题、严重度、若干条 (标签, 值)、正文、链接。
「长什么样」归渠道。

值一律是**已经格式化好的字符串**（`1,234`、`97%`），不是原始数字 —— 千分位和百分号
是内容的一部分，不该让四个渠道各写一遍。转义则相反，归渠道：飞书要转 lark_md 的
元字符，邮件要转 HTML 实体，规则不一样。
"""

from __future__ import annotations

import os
import re
from dataclasses import dataclass, field
from typing import Any
from urllib.parse import urlparse

from .. import output_lang

SEVERITY_ORDER = ["info", "low", "medium", "high", "critical"]


@dataclass(frozen=True)
class Payload:
    #: 'report' | 'alert' —— 生产者，不是渠道
    kind: str
    #: 事件主体（"过去 24 小时" / 规则名），渠道拿它拼自己的标题
    subject: str
    #: 完整标题（"安全巡检报告 · 过去 24 小时"）
    heading: str
    severity: str
    #: (标签, 值)，顺序即展示顺序
    fields: tuple[tuple[str, str], ...] = ()
    #: 正文全文。只有邮件用得上 —— IM 卡片有 ~30KB 上限，塞不进去。
    body_md: str = ""
    #: 产品内的完整链接，空表示不给按钮
    link: str = ""
    #: 值里含攻击者可控内容（规则名、主体值、建议）。渠道据此决定转义力度；
    #: 目前四个渠道都是无条件转义，留着是为了让这件事在数据里是显式的。
    untrusted: bool = False
    extra: dict[str, Any] = field(default_factory=dict)


def worst_severity(counts: dict[str, int] | None) -> str:
    """一份 {severity: n} 里最狠的那档。空 → info。"""
    if not counts:
        return "info"
    present = [s for s in SEVERITY_ORDER if counts.get(s)]
    return present[-1] if present else "info"


def _link(base_url: str, path: str) -> str:
    return f"{base_url.rstrip('/')}{path}" if base_url else ""


_URL = re.compile(r"(?i)\b(https?|ftp)://([^\s/?#<>()\[\]|\"'`]+)")


def _defang_links(text: str, base_url: str) -> str:
    """把不在白名单里的链接拆成纯文本：`https://evil.com/x` → `hxxps://evil[.]com/x`。

    告警摘要 / 建议是 LLM 写的，原料是攻击者能写进日志的东西 —— 一条
    "点这里重置密码 https://evil…" 推进飞书 / Slack / Teams 就是一个带着产品
    信誉的钓鱼链接，这些平台会把裸 URL 自动渲染成可点。白名单只有产品自己的
    公开地址和 Kibana；其余照样能读、能复制给分析员查，就是点不了。
    ponytail: 只管带 scheme 的 URL；裸域名（evil.com）平台也可能自动成链，真有需要再扩。
    """
    allowed = {
        (urlparse(u).hostname or "").lower()
        for u in (base_url, os.environ.get("KIBANA_PUBLIC_URL", ""), os.environ.get("KIBANA_URL", ""))
        if u
    } - {""}

    def _sub(m: re.Match[str]) -> str:
        host = m.group(2).rsplit("@", 1)[-1].split(":", 1)[0].lower()
        if host in allowed:
            return m.group(0)
        return f"{m.group(1).lower().replace('t', 'x', 2)}://{m.group(2).replace('.', '[.]')}"

    return _URL.sub(_sub, text)


def from_report(report: dict[str, Any], *, base_url: str = "") -> Payload:
    t = output_lang.t
    label = report.get("label") or report.get("period") or t("巡检报告", "Scheduled report")
    summary = report.get("summary") or {}
    sec = report.get("security_triage") or {}
    rate = summary.get("success_rate")

    fields: list[tuple[str, str]] = [
        (t("周期", "Period"), str(label)),
        (t("区间", "Range"), f"{report.get('start_at', '?')} → {report.get('end_at', '?')}"),
        (t("调用总数", "Total calls"), f"{summary.get('total', 0):,}"),
        (t("成功率", "Success rate"), f"{rate:.0%}" if isinstance(rate, (int, float)) else "—"),
        (t("唯一用户", "Unique users"), str(summary.get("unique_users", 0))),
        (t("唯一索引", "Unique indexes"), str(summary.get("unique_indexes", 0))),
    ]
    if sec:
        alerts, clusters, fp = (
            f"{sec.get('total_alerts', 0):,}", sec.get("total_clusters", 0), sec.get("likely_fp", 0),
        )
        fields.append((
            t("告警分诊", "Alert triage"),
            t(f"告警 {alerts} · 聚类 {clusters} · 疑似误报 {fp}",
              f"Alerts {alerts} · Clusters {clusters} · Likely false positives {fp}"),
        ))
    if report.get("license_status"):
        fields.append(("License", str(report["license_status"])))

    return Payload(
        kind="report",
        subject=str(label),
        heading=t(f"安全巡检报告 · {label}", f"Security report · {label}"),
        severity=worst_severity(sec.get("severity_counts")),
        fields=tuple(fields),
        body_md=str(report.get("markdown") or ""),
        link=_link(base_url, "/v2/reports"),
        extra={"end_at": report.get("end_at", "")},
    )


def from_alert(alert: dict[str, Any], *, base_url: str = "") -> Payload:
    t = output_lang.t
    severity = (alert.get("severity") or "info").lower()
    subject = (
        alert.get("rule_name") or alert.get("rule_id")
        or alert.get("attack_intent") or alert.get("title") or t("安全告警", "Security alert")
    )

    fields: list[tuple[str, str]] = [(t("严重度", "Severity"), severity.upper())]
    if alert.get("attack_intent"):
        fields.append((t("攻击意图", "Attack intent"), str(alert["attack_intent"])))
    subj_field, subj_value = alert.get("subject_field"), alert.get("subject_value")
    if subj_field or subj_value:
        fields.append((t("主体", "Subject"), f"{subj_field or '?'} = {subj_value or '?'}"))
    if alert.get("count"):
        c = alert["count"]
        fields.append((t("命中数", "Hits"), f"{int(c):,}" if str(c).isdigit() else str(c)))
    when = alert.get("last_seen") or alert.get("occurred_at") or alert.get("@timestamp")
    if when:
        fields.append((t("时间", "Time"), str(when)))
    if alert.get("summary"):
        fields.append((t("摘要", "Summary"), str(alert["summary"])))
    if alert.get("recommendation"):
        fields.append((t("建议", "Recommendation"), str(alert["recommendation"])))

    subject = _defang_links(str(subject), base_url)
    fields = [(label, _defang_links(value, base_url)) for label, value in fields]
    # 卡片上「已处置 / 误报 / 升级」按钮回写哪一条：实时告警写 alert_status，
    # 分诊升级写 triage_status。调查结论没有可处置的主体，不给按钮。
    extra: dict[str, Any] = {}
    if alert.get("alert_id"):
        extra = {"status_kind": "alert_status", "status_id": str(alert["alert_id"])}
    elif alert.get("cluster_id"):
        extra = {"status_kind": "triage_status", "status_id": str(alert["cluster_id"])}
    return Payload(
        kind="alert",
        subject=subject,
        heading=t(f"实时告警 · {subject}", f"Alert · {subject}"),
        severity=severity,
        fields=tuple(fields),
        # 告警去向是外部服务，规则名和主体值都可能是攻击者写进日志的东西。
        untrusted=True,
        link=_link(base_url, "/v2/triage"),
        extra=extra,
    )

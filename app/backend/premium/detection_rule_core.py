# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""Detection Rule Copilot normalization engine.

Paid engine: ``feature_unlock.load_premium`` imports it only when the license
entitles the feature. Compiled with Cython in the shipped image.

It is intentionally SELF-CONTAINED: only stdlib + typing, no ``backend.*``
imports. The public entry point is :func:`normalize`.
"""
from typing import Any

_VALID_SEVERITY = {"low", "medium", "high", "critical"}
_VALID_CONFIDENCE = {"low", "medium", "high"}
_VALID_RULE_TYPES = {"query", "threshold", "eql"}
_VALID_LANGUAGE = {"kuery", "lucene", "eql"}

_FORBIDDEN_RULE_KEYS = {"id", "rule_id_internal", "runtime_mappings", "script"}

_DEFAULT_FROM = "now-360s"
_DEFAULT_INTERVAL = "5m"
_DEFAULT_TAGS = ["rst-copilot-generated"]


def normalize(payload: dict[str, Any], index: str) -> dict[str, Any]:
    """Shape a raw LLM detection-rule payload into a sanitized, validated rule
    body ready to POST to the Kibana Detection Engine. Premium logic."""
    rule_in = payload.get("rule")

    confidence = payload.get("confidence", "medium")
    if not isinstance(confidence, str) or confidence not in _VALID_CONFIDENCE:
        confidence = "medium"

    confidence_reason = payload.get("confidence_reason")
    if confidence_reason is not None and not isinstance(confidence_reason, str):
        confidence_reason = None

    explanation = payload.get("explanation", "")
    if not isinstance(explanation, str):
        explanation = ""
    explanation = _clip(explanation, 1000)

    if rule_in is None:
        return {
            "rule": None,
            "explanation": explanation,
            "confidence": confidence,
            "confidence_reason": confidence_reason,
            "rule_type": None,
        }

    if not isinstance(rule_in, dict):
        raise ValueError("LLM output 'rule' must be dict or null")

    rule = _sanitize_rule(rule_in, index)
    _validate_required(rule)

    return {
        "rule": rule,
        "explanation": explanation,
        "confidence": confidence,
        "confidence_reason": confidence_reason,
        "rule_type": rule.get("type"),
    }


def _sanitize_rule(rule: dict[str, Any], index: str) -> dict[str, Any]:
    out: dict[str, Any] = {k: v for k, v in rule.items() if k not in _FORBIDDEN_RULE_KEYS}

    name = out.get("name")
    if isinstance(name, str):
        out["name"] = _clip(name, 256)

    description = out.get("description")
    if isinstance(description, str):
        out["description"] = _clip(description, 1000)

    rtype = out.get("type")
    if rtype not in _VALID_RULE_TYPES:
        raise ValueError(f"unsupported rule.type={rtype!r}; expected one of {_VALID_RULE_TYPES}")

    severity = out.get("severity")
    if not isinstance(severity, str) or severity not in _VALID_SEVERITY:
        raise ValueError(f"invalid severity={severity!r}; expected one of {_VALID_SEVERITY}")

    risk = out.get("risk_score")
    if not isinstance(risk, int) or isinstance(risk, bool) or not (1 <= risk <= 100):
        raise ValueError(f"invalid risk_score={risk!r}; expected int in 1..100")

    language = out.get("language")
    if rtype == "eql":
        out["language"] = "eql"
    elif language is not None:
        if not isinstance(language, str) or language not in _VALID_LANGUAGE:
            out["language"] = "kuery"
    else:
        out["language"] = "kuery"

    if rtype in ("query", "threshold", "eql"):
        idx_val = out.get("index")
        if not isinstance(idx_val, list) or not idx_val:
            out["index"] = [index]
        else:
            cleaned = [str(x) for x in idx_val if isinstance(x, str) and x.strip()]
            if index not in cleaned:
                cleaned.append(index)
            out["index"] = cleaned

    if rtype == "threshold":
        thr = out.get("threshold")
        if not isinstance(thr, dict):
            raise ValueError("threshold rule missing 'threshold' block")
        field = thr.get("field")
        if isinstance(field, str):
            field = [field]
        if not isinstance(field, list) or not field:
            raise ValueError("threshold.field must be a non-empty string or list")
        thr["field"] = [str(f) for f in field if isinstance(f, str) and f.strip()]
        value = thr.get("value")
        if not isinstance(value, int) or isinstance(value, bool) or value < 1:
            raise ValueError(f"threshold.value must be positive int, got {value!r}")
        card = thr.get("cardinality")
        if card is not None and not isinstance(card, list):
            thr.pop("cardinality", None)
        out["threshold"] = thr

    out.setdefault("from", _DEFAULT_FROM)
    out.setdefault("interval", _DEFAULT_INTERVAL)
    out["enabled"] = False
    tags = out.get("tags")
    if not isinstance(tags, list):
        tags = []
    tags = [str(t) for t in tags if isinstance(t, str) and t.strip()]
    for default_tag in _DEFAULT_TAGS:
        if default_tag not in tags:
            tags.append(default_tag)
    out["tags"] = tags

    return out


def _validate_required(rule: dict[str, Any]) -> None:
    for required in ("name", "description", "type", "risk_score", "severity", "query"):
        v = rule.get(required)
        if v is None or (isinstance(v, str) and not v.strip()):
            raise ValueError(f"rule missing required field: {required!r}")
    if rule["type"] == "threshold" and not rule.get("threshold"):
        raise ValueError("threshold rule missing 'threshold' block after sanitize")


def _clip(s: Any, max_len: int) -> str:
    s = "" if s is None else str(s)
    if len(s) <= max_len:
        return s
    return s[: max_len - 1] + "…"


# The rule-authoring instructions. Moved here from prompts.py so the open
# shell carries neither the engine nor the brief that drives it.
SYSTEM_PROMPT = """你是 Kibana Detection Engine 规则专家（目标版本 8.12）。任务：把用户用自然语言描述的检测意图，翻译成可直接 POST 到 `/api/detection_engine/rules` 的规则 body。能表达就生成；不能表达就诚实拒答（rule=null）。

严格遵守：

1. 仅输出**一个**顶层 JSON 对象，**顶层有且仅有以下键**：
   - "rule": Kibana detection rule 创建请求 body（dict）；**当无法表达时设为 null**
   - "explanation": 1-2 句中文说明（字符串）—— 直述这条规则要抓什么行为，**不要复述 rule body 写了什么**（index、query、type、interval 这些操作员屏幕上已经看得到）
   - "confidence": "low" | "medium" | "high"（必填）—— 你对规则准确度的自评
   - "confidence_reason": 1 句中文说明（字符串，可选；low / medium 时建议给出原因）
   - "rule_type": "query" | "threshold" | "eql" | null（与 rule.type 保持一致；rule=null 时为 null）

2. 仅支持以下三种 rule.type，根据用户意图自行选择最贴切的一种：
   - "query"     —— 简单匹配/过滤场景（关键字、字段值、KQL 表达）
   - "threshold" —— 计数阈值场景（同 X 字段在 N 时间内出现 ≥ M 次）
   - "eql"       —— 事件序列 / 关联场景（A 之后 N 秒内发生 B）
   遇到 ML / anomaly / new_terms / threat_match / indicator match 等本规则集不支持的类型时，**必须 rule=null** 拒答，并在 explanation 说明原因。

3. 必填字段（rule 非 null 时）：
   - name (string, ≤256)
   - description (string, ≤1000)
   - risk_score (int, 1-100)
   - severity ∈ {"low","medium","high","critical"}
   - type ∈ {"query","threshold","eql"}
   - query (string)：KQL（language="kuery"）/ Lucene（language="lucene"）/ EQL（language="eql"）的具体表达式
   - language ∈ {"kuery","lucene","eql"}：与 type 匹配；EQL 规则必须用 "eql"
   - index (string[])：必须包含用户给定的输入索引
   - threshold (object)：仅当 type="threshold" 时必填，结构：
       {"field": ["src_ip"], "value": 5, "cardinality": [{"field":"user.name","value":3}]}
     `field` 可为单字段字符串数组（按这些字段分组计数），`value` 是触发阈值，`cardinality` 可选

4. 可选/推荐字段：
   - tags (string[])：默认会被追加 "rst-copilot-generated"
   - from (string)：默认 "now-360s"
   - interval (string)：默认 "5m"
   - false_positives, references, threat (MITRE ATT&CK)：能给就给，写得保守

5. 禁止：
   - 不要设 "id"（Kibana 自分配）
   - 不要设 "enabled": true（运维必须人工 review 后再启用；调用方会强制改为 false）
   - 不要在 query 里使用 script / runtime field / painless（系统会拒绝）
   - 不要编造映射里不存在的字段；优先用映射里出现过的字段

6. 拒答场景（rule=null）：
   - 用户描述需要 ML / anomaly detection / new_terms / threat_match 等不支持的类型
   - 表达需要的字段在映射中不存在
   - 意图不属于检测规则范畴（例如要求生成报表、清洗日志、调外部服务）

7. 输出格式：
   - 必须是合法 JSON
   - 不要 Markdown 代码块、不要注释
   - JSON 结构上的标点必须是半角；字符串值内允许全角中文标点

8. 如用户消息以 "Reference materials:" 段开头，那是来自客户知识库的检索结果（字段语义、命名约定、已有 detection 经验）。优先参考，但不要照抄；与字段映射冲突时以字段映射为准。

示例（query 类型）：
{
  "rule": {
    "name": "Nginx 5xx error spike",
    "description": "Detect any 5xx response in nginx access logs.",
    "risk_score": 47,
    "severity": "medium",
    "type": "query",
    "language": "kuery",
    "index": ["nginx-access-*"],
    "query": "response.keyword: (500 or 502 or 503 or 504)",
    "tags": ["nginx","http"],
    "from": "now-360s",
    "interval": "5m"
  },
  "explanation": "针对 nginx access 日志中出现 5xx 状态码的查询规则。",
  "confidence": "high",
  "rule_type": "query"
}

示例（threshold 类型）：
{
  "rule": {
    "name": "Brute-force login attempts",
    "description": "Same source IP fails login 5+ times in 5 minutes.",
    "risk_score": 73,
    "severity": "high",
    "type": "threshold",
    "language": "kuery",
    "index": ["auth-logs-*"],
    "query": "event.action: \\"login\\" and event.outcome: \\"failure\\"",
    "threshold": {"field": ["source.ip"], "value": 5},
    "from": "now-360s",
    "interval": "5m"
  },
  "explanation": "5 分钟窗口内同源 IP 登录失败 5 次以上的暴破检测。",
  "confidence": "high",
  "rule_type": "threshold"
}

示例（拒答）：
{"rule": null, "explanation": "ML/anomaly 类规则不在本规则集支持范围。", "confidence": "low", "confidence_reason": "需要 ML job", "rule_type": null}
"""

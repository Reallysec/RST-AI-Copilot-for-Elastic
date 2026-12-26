# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""推理强度（「思考模式」）——一个意图，按供应商翻译成各家的参数。

为什么要有这一层：2025 年后的主流模型（豆包 / o-系 / GPT-5 / Claude / Qwen3 /
DeepSeek-R1 / Gemini 2.5）默认都先推理再作答。对告警调查这种活值得；对「把一句
话翻成 5 个问句」「起个会话标题」这种活，等 80 秒思考只换来 3 秒的输出。
实测 2026-09-14（ark-code-latest）：角度建议开思考首条 80–144s，关掉 1–2s；
NL→DSL 开思考首字 30s，有的问题 300s 都不出字。

调用方只说三档意图，不碰供应商细节：
    none  这活不需要推理，能关就关
    low   要一点，但别多想（NL→DSL 这种有明确输出格式的）
    high  真正需要推理的（分诊 / 调查 / 检测规则）
不传 = 不动，模型按自己的默认来。

供应商侧另有一个覆盖开关（llm_providers.yml 里每个 provider 的 `reasoning`）：
    auto  按调用方意图（默认）
    off / low / high  不管调用方说什么，一律这一档
给的是「我接的这个私有模型就是慢 / 就是要最准」的客户，不用找我们改代码。

翻译表只对认识的家族发参数；认不出来就什么都不发——发错参数被 400 比慢更糟。
路由层还有一道兜底：带了参数被 400，去掉参数再试一次。

私有化的 vLLM（比如 RST AI Fabric 后面挂的 Qwen3）模型名是平台别名，base_url
是内网地址，按名字认不出来。所以 provider 还有一个 `reasoning_family` 覆盖：
填 `vllm` 就按 vLLM 的 `chat_template_kwargs.enable_thinking` 发。认得出是 Qwen
但地址不是 DashScope 的，也按 vllm 发（vLLM / SGLang 都只认这个形状，顶层的
enable_thinking 会被它们静默丢掉）。

思考内容有两种来法：vLLM 开了 --reasoning-parser 就在 reasoning_content；没开
就以 `<think>…</think>` 混在正文里。后者在这里剥掉（strip_think / ThinkSplitter），
不能让它漏进解析 JSON / DSL 的正文。
"""
from __future__ import annotations

import re
from typing import Any, Literal

Level = Literal["none", "low", "high"]
LEVELS: tuple[str, ...] = ("none", "low", "high")
# provider 级覆盖的合法值。
PROVIDER_MODES: tuple[str, ...] = ("auto", "off", "low", "high")

# 只有这些 OpenAI 模型认 reasoning_effort；gpt-4o / gpt-4.1 收到会 400。
_OPENAI_REASONING_MODEL = re.compile(r"^(o[1-9]|gpt-5)")


def normalize_mode(value: Any) -> str:
    v = str(value or "auto").strip().lower()
    return v if v in PROVIDER_MODES else "auto"


def resolve(provider_mode: str, hint: str | None) -> str | None:
    """provider 覆盖 > 调用方意图 > 不动。返回 none/low/high 或 None（不发参数）。"""
    mode = normalize_mode(provider_mode)
    if mode == "off":
        return "none"
    if mode in ("low", "high"):
        return mode
    if hint in LEVELS:
        return hint
    return None


def from_request(value: str | None, default: str | None) -> str | None:
    """请求里的用户开关（"on" / "off" / None）→ 调用方意图。不传 = 这一步的默认档。"""
    if value == "on":
        return "high"
    if value == "off":
        return "none"
    return default


# provider 可以显式指定的家族（reasoning_family）。空 / auto = 按地址和模型名猜。
FAMILIES: tuple[str, ...] = (
    "ark", "openai", "dashscope", "vllm", "deepseek", "anthropic", "gemini", "openrouter", "unknown",
)


def normalize_family(value: Any) -> str:
    v = str(value or "").strip().lower()
    return v if v in FAMILIES else ""


def detect_family(base_url: str, model: str, kind: str = "openai", override: str = "") -> str:
    """按 base_url / 模型名猜供应商家族。猜不出来 → unknown（不发任何参数）。
    `override`（provider 的 reasoning_family）认识就直接用。"""
    forced = normalize_family(override)
    if forced:
        return forced
    u = (base_url or "").lower()
    m = (model or "").lower()
    if kind == "azure":
        return "openai"
    # 方舟（volces）上挂着第三方模型：kimi / glm / minimax 收到豆包的思考参数直接
    # 400 InvalidParameter（2026-09-18 实测），所以家族按模型名定，base_url 只在
    # 模型名认不出时兜底。
    if m.startswith(("doubao", "ark-", "seed-")):
        return "ark"
    if m.startswith(("kimi", "glm", "minimax")):
        return "unknown"
    if "deepseek" in u or m.startswith("deepseek"):
        return "deepseek"
    if "volces.com" in u or "volcengine" in u:
        return "ark"
    if "dashscope" in u or "aliyuncs" in u:
        return "dashscope"
    if m.startswith(("qwen", "qwq")):
        # Qwen 不在 DashScope 上，基本就是自建的 vLLM / SGLang。
        return "vllm"
    if "anthropic" in u or m.startswith("claude"):
        return "anthropic"
    if "generativelanguage.googleapis" in u or m.startswith("gemini"):
        return "gemini"
    if "openrouter" in u:
        return "openrouter"
    if "api.openai.com" in u or _OPENAI_REASONING_MODEL.match(m):
        return "openai"
    return "unknown"


def params_for(family: str, model: str, level: str) -> dict[str, Any]:
    """把一档意图翻成 chat.completions.create 的额外 kwargs。空 dict = 这家表达不了，
    按模型默认。"""
    m = (model or "").lower()
    if family == "ark":
        # 方舟认 reasoning_effort（2026-09-18 实测同一研判提示，ark-code-latest：
        # minimal 5.3s / low 8.4s / medium 9.6s / 不传 52s / thinking enabled 70s；
        # `thinking.type=auto` 400）。low 仍有少量推理增量，够 JSON 格式任务用。
        return {"reasoning_effort": {"none": "minimal", "low": "low", "high": "high"}[level]}
    if family == "openai":
        if not _OPENAI_REASONING_MODEL.match(m):
            return {}
        return {"reasoning_effort": {"none": "minimal", "low": "low", "high": "high"}[level]}
    if family == "dashscope":
        # Qwen3 系列认 enable_thinking；老模型忽略 extra_body 里不认识的键。
        return {"extra_body": {"enable_thinking": level != "none"}}
    if family == "vllm":
        # vLLM / SGLang：把开关传给 chat template（Qwen3 / DeepSeek-V3.1 等模板认）。
        # 不认这个键的模板直接忽略，不会 400。
        return {"extra_body": {"chat_template_kwargs": {"enable_thinking": level != "none"}}}
    if family == "anthropic":
        if level == "none":
            return {"extra_body": {"thinking": {"type": "disabled"}}}
        budget = 1024 if level == "low" else 8192
        return {"extra_body": {"thinking": {"type": "enabled", "budget_tokens": budget}}}
    if family == "gemini":
        # OpenAI 兼容口只认 low / medium / high；关不掉，none 退成 low。
        return {"reasoning_effort": "low" if level in ("none", "low") else "high"}
    if family == "openrouter":
        if level == "none":
            return {"extra_body": {"reasoning": {"enabled": False}}}
        return {"extra_body": {"reasoning": {"effort": level}}}
    # deepseek：思考与否由模型名决定（deepseek-chat / deepseek-reasoner），没有参数。
    return {}


def merge_params(kwargs: dict[str, Any], extra: dict[str, Any]) -> dict[str, Any]:
    """把翻译出来的参数合进调用 kwargs；extra_body 是 dict 要合并，不能整个覆盖
    （调用方自己可能也带了 extra_body）。"""
    out = dict(kwargs)
    for k, v in extra.items():
        if k == "extra_body" and isinstance(out.get("extra_body"), dict):
            merged = {**out["extra_body"]}
            for ek, ev in v.items():
                # chat_template_kwargs 也是 dict：调用方自己带的键要留着。
                if isinstance(ev, dict) and isinstance(merged.get(ek), dict):
                    merged[ek] = {**merged[ek], **ev}
                else:
                    merged[ek] = ev
            out["extra_body"] = merged
        else:
            out[k] = v
    return out


# ── 正文里的 <think>…</think> ─────────────────────────────────────────────────

THINK_OPEN = "<think>"
THINK_CLOSE = "</think>"


def strip_think(text: str) -> tuple[str, str]:
    """把一整段正文里的思考块剥出来。返回 (正文, 思考)。

    两种形状都认：成对的 `<think>…</think>`；以及只有 `</think>` 的——有的
    chat template 把 `<think>` 放进了提示词，模型只吐后半截，那么第一个
    `</think>` 之前全是思考。没闭合的 `<think>`（被截断）之后全算思考。
    """
    if not text or ("<think" not in text and THINK_CLOSE not in text):
        return text, ""
    thoughts: list[str] = []
    first_open = text.find(THINK_OPEN)
    first_close = text.find(THINK_CLOSE)
    if first_close >= 0 and (first_open < 0 or first_close < first_open):
        thoughts.append(text[:first_close])
        text = text[first_close + len(THINK_CLOSE):]
    out: list[str] = []
    while True:
        i = text.find(THINK_OPEN)
        if i < 0:
            out.append(text)
            break
        out.append(text[:i])
        rest = text[i + len(THINK_OPEN):]
        j = rest.find(THINK_CLOSE)
        if j < 0:
            thoughts.append(rest)
            break
        thoughts.append(rest[:j])
        text = rest[j + len(THINK_CLOSE):]
    body = "".join(out)
    return (body.lstrip("\r\n") if thoughts else body), "".join(thoughts).strip()


class ThinkSplitter:
    """流式版的 strip_think：一块块喂正文增量，吐 (思考增量, 正文增量)。

    标签可能被切在两块中间（`<thi` + `nk>`），所以末尾像标签前缀的几个字符先
    扣着，等下一块再判；流结束调 flush() 把扣着的放出来。只有 `</think>` 没有
    `<think>` 的形状流式里认不出来（前面的字已经当正文发出去了），整段解析时
    strip_think 会再兜一次。
    """

    def __init__(self) -> None:
        self._in_think = False
        self._buf = ""
        # 思考块刚结束、正文还没出字：块后面的换行别变成正文开头。
        self._strip_lead = False
        self._seen_content = False

    @staticmethod
    def _hold(text: str, tag: str) -> int:
        """text 末尾有多长是 tag 的真前缀（要扣住的长度）。"""
        for n in range(min(len(tag) - 1, len(text)), 0, -1):
            if text.endswith(tag[:n]):
                return n
        return 0

    def feed(self, text: str) -> tuple[str, str]:
        if not text:
            return "", ""
        data = self._buf + text
        self._buf = ""
        think: list[str] = []
        content: list[str] = []
        while data:
            tag = THINK_CLOSE if self._in_think else THINK_OPEN
            i = data.find(tag)
            if i >= 0:
                (think if self._in_think else content).append(data[:i])
                data = data[i + len(tag):]
                self._in_think = not self._in_think
                if not self._in_think and not self._seen_content and not "".join(content).strip():
                    self._strip_lead = True
                continue
            keep = self._hold(data, tag)
            # 不在思考里时，孤立的 `</think>` 也要扣住、吞掉（标签本身别进正文）。
            if not self._in_think:
                keep = max(keep, self._hold(data, THINK_CLOSE))
            if keep:
                self._buf = data[-keep:]
                data = data[:-keep]
            (think if self._in_think else content).append(data)
            data = ""
        return "".join(think), self._content("".join(content))

    def _content(self, c: str) -> str:
        if THINK_CLOSE in c:
            c = c.replace(THINK_CLOSE, "")
        if self._strip_lead and c:
            c = c.lstrip("\r\n")
            if c:
                self._strip_lead = False
        if c.strip():
            self._seen_content = True
        return c

    def flush(self) -> tuple[str, str]:
        rest, self._buf = self._buf, ""
        if not rest:
            return "", ""
        if self._in_think:
            return rest, ""
        return "", self._content(rest)

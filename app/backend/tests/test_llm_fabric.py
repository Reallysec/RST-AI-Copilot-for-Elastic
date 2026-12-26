# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""私有 OpenAI 兼容平台（RST AI Fabric / vLLM）接入 —— 不碰真模型。

盯五件事：
  1. 错误分类：被内容 / PII 拦的不 failover；额度、限流、鉴权、上游错误照常
     failover；限流原地等 Retry-After 再试一次；错误描述带 request_id。
  2. <think>…</think> 混在正文里（vLLM 没开 --reasoning-parser）：整段剥、流式
     剥（标签被切在两块之间也认），不漏进 content。
  3. vLLM 的关思考参数：chat_template_kwargs.enable_thinking；reasoning_family 覆盖。
  4. TLS：CA 包 / 关校验一路传到 httpx 客户端（chat + embedding）。
  5. 测试连接：GET /models 返回模型列表；失败带 request_id；换主机不沿用旧 Key。
"""
from __future__ import annotations

import asyncio
import sys
from pathlib import Path
from types import SimpleNamespace

import httpx
import openai
import pytest
import yaml

_APP = Path(__file__).resolve().parent.parent.parent
if str(_APP) not in sys.path:
    sys.path.insert(0, str(_APP))

from backend import embeddings, license_state, llm_reasoning, llm_router  # noqa: E402
from backend.api_errors import ApiError  # noqa: E402
from backend.llm_router import (  # noqa: E402
    AllProvidersFailed, LLMRequestRejected, LLMRouter, Provider, classify_error, describe_error,
)

_REQ = httpx.Request("POST", "http://fabric.local:8080/v1/chat/completions")


def _api_error(status: int, code: str, *, rid: str = "req-abc", retry_after: str | None = None):
    """真的 openai SDK 异常，和平台回包同形状。"""
    headers = {"x-request-id": rid}
    if retry_after is not None:
        headers["retry-after"] = retry_after
    body = {"error": {"message": f"{code} happened", "type": "x", "code": code}}
    resp = httpx.Response(status, headers=headers, json=body, request=_REQ)
    cls = {
        400: openai.BadRequestError, 401: openai.AuthenticationError,
        403: openai.PermissionDeniedError, 404: openai.NotFoundError,
        429: openai.RateLimitError,
    }.get(status, openai.APIStatusError)
    if status >= 500:
        cls = openai.InternalServerError
    return cls(f"Error code: {status} - {body}", response=resp, body=body["error"])


# ── 1. 错误分类 ──────────────────────────────────────────────────────────────

@pytest.mark.parametrize("status,code,category,failover", [
    (400, "content_blocked", "blocked", False),
    (400, "pii_blocked", "blocked", False),
    (400, "invalid_json", "blocked", False),
    (401, "key_expired", "auth", True),
    (401, "invalid_api_key", "auth", True),
    (403, "model_not_allowed", "forbidden", True),
    (404, "model_not_found", "not_found", True),
    (429, "rate_limit_rpm", "rate_limited", True),
    (429, "model_busy", "rate_limited", True),
    (429, "insufficient_quota", "quota", True),
    (429, "budget_exceeded", "quota", True),
    (402, "insufficient_balance", "quota", True),
    (413, "body_too_large", "too_large", True),
    (502, "upstream_unavailable", "upstream", True),
])
def test_classify_platform_errors(status, code, category, failover):
    info = classify_error(_api_error(status, code))
    assert (info.category, info.failover) == (category, failover)
    assert info.code == code
    assert info.request_id == "req-abc"


def test_classify_unknown_400_still_fails_over():
    # 普通的 400（比如参数不认）保持原来的行为：换下一家。
    class _Bad(Exception):
        status_code = 400
    assert classify_error(_Bad("x")).failover is True


def test_describe_error_has_hint_code_and_request_id(monkeypatch):
    monkeypatch.setattr("backend.output_lang.current", lambda: "zh", raising=False)
    s = describe_error(_api_error(429, "insufficient_quota", rid="req-777"), "fabric")
    assert "insufficient_quota" in s
    assert "request_id=req-777" in s and "provider=fabric" in s


def test_retry_after_parsed_and_clamped():
    assert classify_error(_api_error(429, "rate_limit_tpm", retry_after="1")).retry_after == 1.0
    assert classify_error(_api_error(429, "rate_limit_tpm", retry_after="999")).retry_after == 5.0


# ── 1b. 路由按分类走 ─────────────────────────────────────────────────────────

class _Comp:
    """按脚本一次次抛 / 返回。"""

    def __init__(self, script):
        self.script = list(script)
        self.calls: list[dict] = []

    async def create(self, **kw):
        self.calls.append(kw)
        item = self.script.pop(0) if self.script else "ok"
        if isinstance(item, Exception):
            raise item
        if kw.get("stream"):
            chunks = item if isinstance(item, list) else []

            async def _gen():
                for c in chunks:
                    yield c
            return _gen()
        return item if not isinstance(item, str) else _resp(item)


def _resp(content: str):
    msg = SimpleNamespace(content=content)
    return SimpleNamespace(choices=[SimpleNamespace(message=msg)])


def _two_routers(monkeypatch, script_a, script_b):
    monkeypatch.setattr(license_state, "premium_entitled", lambda _f: True)
    a = Provider(id="a", base_url="http://fabric-a:8080/v1", api_key="k", model="m")
    b = Provider(id="b", base_url="http://fabric-b:8080/v1", api_key="k", model="m")
    comps = {"a": _Comp(script_a), "b": _Comp(script_b)}
    r = LLMRouter([a, b])
    r._get_client = lambda p: SimpleNamespace(chat=SimpleNamespace(completions=comps[p.id]))  # type: ignore[method-assign]
    return r, comps


def test_content_blocked_does_not_fail_over(monkeypatch):
    r, comps = _two_routers(monkeypatch, [_api_error(400, "pii_blocked", rid="req-pii")], [])
    with pytest.raises(LLMRequestRejected) as ei:
        asyncio.run(r.chat_completion(messages=[{"role": "user", "content": "x"}]))
    assert "req-pii" in str(ei.value)
    assert comps["b"].calls == []  # 同一段内容没有转给另一家


def test_blocked_with_reasoning_params_is_not_resent(monkeypatch):
    # 带推理参数被 400 时路由会去掉参数重试——被内容拦的不该走这条。
    r, comps = _two_routers(monkeypatch, [_api_error(400, "content_blocked")], [])
    r._providers[0].reasoning_family = "vllm"
    with pytest.raises(LLMRequestRejected):
        asyncio.run(r.chat_completion(messages=[], reasoning="none"))
    assert len(comps["a"].calls) == 1


def test_rate_limit_retries_same_provider_once(monkeypatch):
    slept: list[float] = []

    async def _sleep(s):
        slept.append(s)
    monkeypatch.setattr(llm_router.asyncio, "sleep", _sleep)
    r, comps = _two_routers(monkeypatch, [_api_error(429, "model_busy", retry_after="1"), "ok"], [])
    _, p = asyncio.run(r.chat_completion(messages=[]))
    assert p.id == "a" and len(comps["a"].calls) == 2 and comps["b"].calls == []
    assert slept == [1.0]


def test_stream_blocked_does_not_fail_over(monkeypatch):
    monkeypatch.setenv("RST_LLM_STREAM_USAGE", "0")
    r, comps = _two_routers(monkeypatch, [_api_error(400, "content_blocked")], [[]])

    async def _drain():
        return [c async for c in r.chat_completion_stream(messages=[])]

    with pytest.raises(LLMRequestRejected):
        asyncio.run(_drain())
    assert comps["b"].calls == []
    assert len(comps["a"].calls) == 1  # 去掉可选参数重试也不做


def test_first_provider_only_without_failover(monkeypatch):
    """开源版只用第一家：它挂了就报错，不碰第二家。切换的用例在 tests/ee/。"""
    monkeypatch.setenv("RST_LLM_STREAM_USAGE", "0")
    r, comps = _two_routers(
        monkeypatch, [_api_error(502, "upstream_error", rid=x) for x in ("req-1", "req-2")], ["fine"])
    monkeypatch.setattr(license_state, "premium_entitled", lambda _f: False)
    with pytest.raises(AllProvidersFailed, match="req-1"):
        asyncio.run(r.chat_completion(messages=[]))

    async def _drain():
        return [c async for c in r.chat_completion_stream(messages=[])]

    with pytest.raises(AllProvidersFailed, match="req-2"):
        asyncio.run(_drain())
    assert comps["b"].calls == []


# ── 2. <think> ───────────────────────────────────────────────────────────────

@pytest.mark.parametrize("text,body,thought", [
    ('<think>先看字段</think>\n\n{"dsl":{}}', '{"dsl":{}}', "先看字段"),
    ('想了一会儿</think>\n{"a":1}', '{"a":1}', "想了一会儿"),  # 只有闭合标签
    ('{"a":1}', '{"a":1}', ""),
    ("<think>被截断了", "", "被截断了"),
    ("前<think>a</think>中<think>b</think>后", "前中后", "ab"),
])
def test_strip_think(text, body, thought):
    assert llm_reasoning.strip_think(text) == (body, thought)


def _feed_all(pieces):
    s = llm_reasoning.ThinkSplitter()
    think, body = [], []
    for piece in pieces:
        t, b = s.feed(piece)
        think.append(t)
        body.append(b)
    t, b = s.flush()
    think.append(t)
    body.append(b)
    return "".join(think), "".join(body)


def test_splitter_tag_split_across_every_boundary():
    text = '<think>推理 a<b</think>\n\n{"dsl": {"size": 0}}'
    # 每个字符一块：标签必然被切开。
    assert _feed_all(list(text)) == ("推理 a<b", '{"dsl": {"size": 0}}')
    # 任意两段切法都一样。
    for i in range(len(text) + 1):
        assert _feed_all([text[:i], text[i:]]) == ("推理 a<b", '{"dsl": {"size": 0}}'), i


def test_splitter_passthrough_and_lone_lt():
    assert _feed_all(["a < b", " <"]) == ("", "a < b <")
    assert _feed_all(["x</thi", "nk>y"]) == ("", "xy")  # 孤立的闭合标签不进正文


def _chunk(content=None, reasoning=None):
    delta = SimpleNamespace(content=content)
    if reasoning is not None:
        delta.reasoning_content = reasoning
    return SimpleNamespace(choices=[SimpleNamespace(delta=delta)], usage=None)


def test_router_stream_routes_inline_think_to_reasoning(monkeypatch):
    monkeypatch.setenv("RST_LLM_STREAM_USAGE", "0")
    pieces = ["<thi", "nk>先", "想想</th", "ink>\n", '{"ok"', ": 1}", "<"]
    chunks = [_chunk(p) for p in pieces] + [SimpleNamespace(choices=[], usage=None)]
    r, _ = _two_routers(monkeypatch, [chunks], [])

    async def _drain():
        return [c async for _, c in r.chat_completion_stream(messages=[])]

    out = asyncio.run(_drain())
    content = "".join((c.choices[0].delta.content or "") for c in out if c.choices)
    reasoning = "".join((getattr(c.choices[0].delta, "reasoning_content", None) or "")
                        for c in out if c.choices)
    assert content == '{"ok": 1}<'
    assert reasoning == "先想想"


def test_router_non_stream_strips_think(monkeypatch):
    r, _ = _two_routers(monkeypatch, ['<think>嗯</think>\n{"x": 1}'], [])
    resp, _ = asyncio.run(r.chat_completion(messages=[]))
    msg = resp.choices[0].message
    assert msg.content == '{"x": 1}'
    assert msg.reasoning_content == "嗯"


# ── 3. vLLM 关思考 ───────────────────────────────────────────────────────────

def test_vllm_family_params():
    assert llm_reasoning.params_for("vllm", "rst-chat", "none") == {
        "extra_body": {"chat_template_kwargs": {"enable_thinking": False}}}
    assert llm_reasoning.params_for("vllm", "rst-chat", "high") == {
        "extra_body": {"chat_template_kwargs": {"enable_thinking": True}}}


def test_detect_family_vllm():
    # 平台别名认不出 → unknown；显式覆盖 → vllm；Qwen 不在 DashScope 上 → vllm。
    assert llm_reasoning.detect_family("http://10.1.1.5:8080/v1", "rst-chat") == "unknown"
    assert llm_reasoning.detect_family("http://10.1.1.5:8080/v1", "rst-chat", "openai", "vllm") == "vllm"
    assert llm_reasoning.detect_family("http://10.1.1.5:8080/v1", "qwen3-32b") == "vllm"
    assert llm_reasoning.detect_family("https://dashscope.aliyuncs.com/compatible-mode/v1", "qwen3-32b") == "dashscope"
    assert llm_reasoning.detect_family("x", "m", "openai", "garbage") == "unknown"


def test_router_off_sends_chat_template_kwargs(monkeypatch):
    r, comps = _two_routers(monkeypatch, ["ok"], [])
    r._providers[0].reasoning_family = "vllm"
    r._providers[0].reasoning = "off"
    asyncio.run(r.chat_completion(messages=[], reasoning="high",
                                  extra_body={"chat_template_kwargs": {"foo": 1}}))
    eb = comps["a"].calls[0]["extra_body"]
    assert eb["chat_template_kwargs"] == {"foo": 1, "enable_thinking": False}


# ── 4. TLS ───────────────────────────────────────────────────────────────────

def test_build_http_client_defaults_to_none():
    assert llm_router.build_http_client("", True) is None


def test_build_http_client_verify_off_and_ca(monkeypatch, tmp_path):
    captured: list[dict] = []

    class _Fake:
        def __init__(self, **kw):
            captured.append(kw)
    monkeypatch.setattr(openai, "DefaultAsyncHttpxClient", _Fake)
    llm_router.build_http_client("", False)
    assert captured[-1]["verify"] is False

    import certifi
    llm_router.build_http_client(certifi.where(), True)
    import ssl
    assert isinstance(captured[-1]["verify"], ssl.SSLContext)

    with pytest.raises(FileNotFoundError):
        llm_router.build_http_client(str(tmp_path / "missing.pem"), True)


def test_router_client_gets_tls_settings(monkeypatch):
    seen: list[tuple] = []
    sentinel = object()

    def _fake(ca, verify, who=""):
        seen.append((ca, verify, who))
        return sentinel if (ca or not verify) else None
    monkeypatch.setattr(llm_router, "build_http_client", _fake)
    built: list[dict] = []
    monkeypatch.setattr(llm_router, "AsyncOpenAI", lambda **kw: built.append(kw) or kw)

    p = Provider(id="fab", base_url="https://fabric:8443/v1", api_key="k", model="m", tls_verify=False)
    r = LLMRouter([p])
    r._get_client(p)
    assert built[-1]["http_client"] is sentinel
    # 校验开关是连接身份的一部分：改了要换客户端。
    p2 = Provider(id="fab", base_url="https://fabric:8443/v1", api_key="k", model="m")
    r._get_client(p2)
    assert "http_client" not in built[-1]
    assert len(r._clients) == 2


def test_save_and_load_tls_fields(tmp_path, monkeypatch):
    import certifi
    cfg = tmp_path / "llm.yml"
    monkeypatch.setenv("RST_LLM_CONFIG", str(cfg))
    llm_router.reset()
    llm_router.save_providers([
        {"id": "fabric", "base_url": "https://fabric:8443/v1", "api_key": "sk-rst-x", "model": "rst-chat",
         "ca_bundle": certifi.where(), "tls_verify": True, "reasoning_family": "vllm"},
        {"id": "plain", "base_url": "http://x/v1", "api_key": "k", "model": "m", "tls_verify": "false"},
    ])
    raw = yaml.safe_load(cfg.read_text(encoding="utf-8"))
    fab, plain = raw["providers"]
    assert fab["ca_bundle"] == certifi.where() and "tls_verify" not in fab
    assert fab["reasoning_family"] == "vllm"
    assert plain["tls_verify"] is False and "ca_bundle" not in plain
    st = {p["id"]: p for p in llm_router.get_router().status()["providers"]}
    assert st["plain"]["tls_verify"] is False and st["fabric"]["reasoning_family"] == "vllm"
    llm_router.reset()


def test_save_rejects_missing_ca(tmp_path, monkeypatch):
    monkeypatch.setenv("RST_LLM_CONFIG", str(tmp_path / "llm.yml"))
    llm_router.reset()
    with pytest.raises(ValueError):
        llm_router.save_providers([{"id": "f", "base_url": "https://f/v1", "api_key": "k", "model": "m",
                                    "ca_bundle": str(tmp_path / "nope.pem")}])
    llm_router.reset()


def test_embedding_inherits_tls_from_same_host_provider(monkeypatch):
    p = Provider(id="fab", base_url="https://fabric:8443/v1", api_key="k", model="m",
                 ca_bundle="/certs/ca.pem", tls_verify=True)
    monkeypatch.setattr(embeddings, "get_router", lambda: LLMRouter([p]))
    assert embeddings.embed_tls("https://fabric:8443/v1") == ("/certs/ca.pem", True)
    assert embeddings.embed_tls("https://other:8443/v1") == ("", True)
    # yml embedding 段显式配了就用它的。
    assert embeddings.embed_tls("https://fabric:8443/v1", {"tls_verify": False}) == ("", False)


# ── 5. 测试连接（GET /models）────────────────────────────────────────────────

def _mock_transport(handler):
    def _client(ca="", verify=True, who=""):
        return httpx.AsyncClient(transport=httpx.MockTransport(handler))
    return _client


def test_probe_lists_models(monkeypatch):
    seen: dict = {}

    def handler(request: httpx.Request):
        seen["path"] = request.url.path
        seen["auth"] = request.headers.get("authorization")
        return httpx.Response(200, json={"object": "list", "data": [
            {"id": "rst-chat", "object": "model", "created": 0, "owned_by": "rst"},
            {"id": "rst-embed", "object": "model", "created": 0, "owned_by": "rst"},
        ]})
    monkeypatch.setattr(llm_router, "build_http_client", _mock_transport(handler))
    out = asyncio.run(llm_router.probe_provider({
        "id": "fabric", "base_url": "http://fabric:8080/v1", "api_key": "sk-rst-abc", "model": "rst-chat",
    }))
    assert out["ok"] is True
    assert out["models"] == ["rst-chat", "rst-embed"]
    assert out["model_listed"] is True
    assert seen == {"path": "/v1/models", "auth": "Bearer sk-rst-abc"}


def test_probe_failure_carries_request_id(monkeypatch):
    def handler(request):
        return httpx.Response(401, headers={"x-request-id": "req-401"},
                              json={"error": {"message": "key expired", "type": "auth", "code": "key_expired"}})
    monkeypatch.setattr(llm_router, "build_http_client", _mock_transport(handler))
    out = asyncio.run(llm_router.probe_provider({
        "base_url": "http://fabric:8080/v1", "api_key": "sk-rst-old",
    }))
    assert out["ok"] is False
    assert out["request_id"] == "req-401"
    assert "key_expired" in out["error"] and "req-401" in out["error"]


def test_probe_blank_key_only_reused_for_same_host(monkeypatch):
    p = Provider(id="fabric", base_url="http://fabric:8080/v1", api_key="sk-stored", model="m")
    monkeypatch.setattr(llm_router, "get_router", lambda: LLMRouter([p]))
    with pytest.raises(ApiError):
        asyncio.run(llm_router.probe_provider({"id": "fabric", "base_url": "http://evil:8080/v1"}))

    def handler(request):
        assert request.headers["authorization"] == "Bearer sk-stored"
        return httpx.Response(200, json={"object": "list", "data": []})
    monkeypatch.setattr(llm_router, "build_http_client", _mock_transport(handler))
    out = asyncio.run(llm_router.probe_provider({"id": "fabric", "base_url": "http://fabric:8080/v1"}))
    assert out["ok"] is True and out["models"] == [] and out["model_listed"] is None

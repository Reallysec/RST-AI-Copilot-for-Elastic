# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""LLM router: provider configuration and the calls to a provider.

Loads provider list from `RST_LLM_CONFIG` YAML file (default
`<install_dir>/llm_providers.yml`). Falls back to single-provider env vars
(`LLM_API_KEY` / `LLM_BASE_URL` / `LLM_MODEL`) for v0.x compatibility.

Calls go to the first enabled provider. Moving on to the next one when it fails
is an Enterprise feature (``ee/llm_failover.py``).

Each provider is an OpenAI-compatible HTTP endpoint. The OpenAI Python SDK is
the underlying client. Health stats (last_ok_at / consec_failures / etc.) are
exposed via /api/llm/providers for ops dashboards.
"""

from __future__ import annotations

import asyncio
import logging
import os
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import yaml
from openai import AsyncAzureOpenAI, AsyncOpenAI

from . import llm_reasoning, output_lang
from .api_errors import ApiError

logger = logging.getLogger("rst.llm_router")

DEFAULT_CONFIG = Path(__file__).parent.parent / "llm_providers.yml"


@dataclass
class Provider:
    id: str
    base_url: str
    api_key: str
    model: str
    # Provider protocol dispatched in _get_client: "openai" (AsyncOpenAI, incl.
    # any OpenAI-compatible endpoint / gateway) or "azure" (AsyncAzureOpenAI).
    kind: str = "openai"
    # Azure only — API version, e.g. "2024-06-01". Ignored by other kinds.
    api_version: str = ""
    # Generous default — investigate / triage / report are long structured-
    # output calls that legitimately run 40–110s; 60s would intermittently
    # time them out.
    timeout_s: float = 180.0
    enabled: bool = True
    tags: list[str] = field(default_factory=list)
    # 推理强度覆盖：auto（按调用方意图）| off | low | high。见 llm_reasoning.py。
    reasoning: str = "auto"
    # 推理参数按哪家的形状发：""=按地址/模型名猜；vllm=chat_template_kwargs（私有
    # vLLM 平台的模型名是别名，猜不出来时填这个）。见 llm_reasoning.FAMILIES。
    reasoning_family: str = ""
    # HTTPS 走私有 CA / 自签证书时：CA 证书包路径（网关容器里的路径，推荐）。
    ca_bundle: str = ""
    # False = 不校验证书。只给内网排障用，日志和界面都会大声警告。
    tls_verify: bool = True
    # runtime stats
    last_ok_at: float = 0.0
    last_fail_at: float = 0.0
    last_error: str = ""
    consec_failures: int = 0
    total_calls: int = 0
    total_failures: int = 0


class AllProvidersFailed(RuntimeError):
    """Raised when every provider that was tried failed."""


class ProviderFailed(RuntimeError):
    """One provider failed in a way another provider may not (internal)."""

    def __init__(self, desc: str, *, quota: bool = False) -> None:
        super().__init__(desc)
        self.quota = quota


class LLMRequestRejected(RuntimeError):
    """模型平台按内容拦下了这次请求（content_blocked / pii_blocked / invalid_json）。

    不 failover：把同一段被拦的内容转发给另一家，等于绕过平台的内容 / 敏感信息
    管控。"""


# ── TLS（私有 CA / 自签证书）──────────────────────────────────────────────────


def build_http_client(ca_bundle: str = "", tls_verify: bool = True, *, who: str = "") -> Any:
    """按 CA 包 / 校验开关建 httpx 客户端；都是默认值就返回 None（用 SDK 自己的）。

    用 openai.DefaultAsyncHttpxClient 而不是裸 httpx.AsyncClient：保留 SDK 的
    连接池 / 跟随重定向默认值，只换掉证书校验。CA 文件不存在在这里就抛——调用方
    当成这个供应商的失败处理。"""
    ca = (ca_bundle or "").strip()
    if tls_verify and not ca:
        return None
    from openai import DefaultAsyncHttpxClient
    if not tls_verify:
        logger.warning(
            "llm_tls_verify_disabled — TLS 证书校验已关闭，只应在内网排障时使用",
            extra={"target": who},
        )
        return DefaultAsyncHttpxClient(verify=False)
    import ssl
    ctx = ssl.create_default_context(cafile=ca)
    return DefaultAsyncHttpxClient(verify=ctx)


def validate_ca_bundle(ca_bundle: str, owner: str) -> str:
    """保存时就校验 CA 路径，别等到第一次调用才在 httpx 里炸。"""
    ca = (ca_bundle or "").strip()
    if ca and not Path(ca).is_file():
        raise ValueError(output_lang.t(
            f"{owner} 的 CA 证书文件不存在：{ca}（填网关容器内的路径，例如 /app/state/certs/ca.pem）",
            f"{owner}: CA bundle not found: {ca} (use a path inside the gateway container, "
            f"e.g. /app/state/certs/ca.pem)",
        ))
    return ca


# ── 错误分类（OpenAI 格式 {"error":{"message","type","code"}}）────────────────

# 不 failover：换一家发同样的内容等于绕过平台的内容 / PII 管控。
_NO_FAILOVER_CODES = frozenset({"content_blocked", "pii_blocked", "invalid_json"})
_QUOTA_CODES = frozenset({"insufficient_quota", "budget_exceeded", "insufficient_balance"})
_AUTH_CODES = frozenset({"invalid_api_key", "key_disabled", "key_expired"})


@dataclass
class LLMErrorInfo:
    category: str  # blocked | auth | forbidden | not_found | rate_limited | quota |
    #               too_large | upstream | bad_request | network | timeout | other
    failover: bool
    status: int | None = None
    code: str = ""
    message: str = ""
    request_id: str = ""
    retry_after: float = 1.0


def _retry_after(e: Exception) -> float:
    try:
        raw = e.response.headers.get("retry-after")  # type: ignore[attr-defined]
        return min(max(float(raw), 0.2), 5.0)
    except Exception:  # noqa: BLE001
        return 1.0


def classify_error(e: Exception) -> LLMErrorInfo:
    """把一次调用失败翻成「要不要换下一家」+ 给人看的类别。认不出的一律
    failover（保持原来的行为）。"""
    status = getattr(e, "status_code", None)
    status = status if isinstance(status, int) else None
    body = getattr(e, "body", None)
    code = getattr(e, "code", None) or (body.get("code") if isinstance(body, dict) else None) or ""
    code = str(code)
    msg = body.get("message") if isinstance(body, dict) else ""
    rid = getattr(e, "request_id", None)
    if not rid:
        try:
            rid = e.response.headers.get("x-request-id")  # type: ignore[attr-defined]
        except Exception:  # noqa: BLE001
            rid = None
    info = LLMErrorInfo(category="other", failover=True, status=status, code=code,
                        message=str(msg or "")[:300], request_id=str(rid or ""))
    if status is None:
        name = type(e).__name__
        if "Timeout" in name:
            info.category = "timeout"
        elif "Connection" in name:
            info.category = "network"
        return info
    if code in _NO_FAILOVER_CODES:
        info.category, info.failover = "blocked", False
    elif code in _QUOTA_CODES or status == 402:
        info.category = "quota"
    elif status == 401 or code in _AUTH_CODES:
        info.category = "auth"
    elif status == 403:
        info.category = "forbidden"
    elif status == 404:
        info.category = "not_found"
    elif status == 429:
        info.category = "rate_limited"
        info.retry_after = _retry_after(e)
    elif status == 413:
        info.category = "too_large"
    elif status >= 500:
        info.category = "upstream"
    elif status == 400:
        info.category = "bad_request"
    return info


def _hint(info: LLMErrorInfo) -> str:
    t = output_lang.t
    return {
        "blocked": t("请求被模型平台按内容策略拦截，未转发给其他供应商",
                     "Blocked by the model platform's content policy; not forwarded to other providers"),
        "quota": t("额度已用完，请联系管理员", "Quota exhausted. Contact your administrator"),
        "auth": t("API Key 无效、已停用或已过期，请检查该供应商的密钥",
                  "API key is invalid, disabled or expired. Check this provider's key"),
        "forbidden": t("该 Key 无权使用此模型或来源 IP 未授权",
                       "This key is not allowed to use the model, or the source IP is not allowed"),
        "not_found": t("模型不存在，请检查模型名（填平台上的公开名 / 别名）",
                       "Model not found. Check the model name (use the platform's public name / alias)"),
        "rate_limited": t("模型平台限流或繁忙，请稍后重试", "Rate limited or busy. Retry shortly"),
        "too_large": t("请求体过大", "Request body too large"),
        "upstream": t("模型上游不可用", "Upstream model unavailable"),
        "network": t("连不上模型服务（地址 / 网络 / TLS 证书）",
                     "Cannot reach the model service (address / network / TLS certificate)"),
        "timeout": t("模型响应超时", "The model timed out"),
    }.get(info.category, "")


def describe_error(e: Exception, provider_id: str = "") -> str:
    """一行给日志 / 界面的错误描述：提示 + 平台的 code/message + request_id（运维
    拿它去对平台的调用日志）。"""
    info = classify_error(e)
    parts: list[str] = []
    hint = _hint(info)
    if hint:
        parts.append(hint)
    detail = info.message or str(e)
    if info.status is not None:
        detail = f"HTTP {info.status}{' ' + info.code if info.code else ''}: {detail}"
    parts.append(detail[:300])
    tail = []
    if provider_id:
        tail.append(f"provider={provider_id}")
    if info.request_id:
        tail.append(f"request_id={info.request_id}")
    out = " — ".join(parts)
    return f"{out} [{' '.join(tail)}]" if tail else out


# ── <think>…</think> 混在正文里（vLLM 没开 --reasoning-parser）────────────────


def _set_reasoning(obj: Any, text: str) -> None:
    """把剥出来的思考挂到 reasoning_content 上（已有就接在后面）。SDK 的模型允许
    额外属性；挂不上也无所谓，正文已经干净了。"""
    try:
        prev = getattr(obj, "reasoning_content", None)
        obj.reasoning_content = (prev or "") + text if isinstance(prev, str) else text
    except Exception:  # noqa: BLE001
        pass


def _strip_think_from_response(resp: Any) -> None:
    for choice in getattr(resp, "choices", None) or []:
        msg = getattr(choice, "message", None)
        content = getattr(msg, "content", None)
        if not isinstance(content, str):
            continue
        body, thought = llm_reasoning.strip_think(content)
        if body == content:
            continue
        try:
            msg.content = body
        except Exception:  # noqa: BLE001
            continue
        if thought:
            _set_reasoning(msg, thought)


def _split_think_in_chunk(chunk: Any, splitter: llm_reasoning.ThinkSplitter) -> bool:
    """原地改一个流式块：正文里的思考挪到 delta.reasoning_content。返回这块有没有
    choices（给收尾块当模板）。"""
    try:
        delta = chunk.choices[0].delta
    except (AttributeError, IndexError, TypeError):
        return False
    content = getattr(delta, "content", None)
    if not isinstance(content, str) or not content:
        return True
    think, body = splitter.feed(content)
    try:
        delta.content = body or None
    except Exception:  # noqa: BLE001
        return True
    if think:
        _set_reasoning(delta, think)
    return True


def _think_tail_chunk(splitter: llm_reasoning.ThinkSplitter, template: Any) -> Any:
    """流结束时 splitter 扣着的那几个字符（像标签前缀但最后不是）补成一个块发出去。"""
    think, body = splitter.flush()
    if not think and not body:
        return None
    from types import SimpleNamespace
    delta = SimpleNamespace(content=body or None, reasoning_content=think or None, role=None,
                            tool_calls=None)
    choice = SimpleNamespace(index=0, delta=delta, finish_reason=None)
    return SimpleNamespace(
        id=getattr(template, "id", ""), choices=[choice], usage=None,
        model=getattr(template, "model", ""), object="chat.completion.chunk",
    )


def _stream_usage_enabled() -> bool:
    """Ask the provider to emit a final usage chunk on streaming calls (token
    accounting). On by default — OpenAI-compatible endpoints incl. Volcengine
    Ark support it. Set RST_LLM_STREAM_USAGE=0 to disable for a provider that
    rejects the `stream_options` param."""
    return os.environ.get("RST_LLM_STREAM_USAGE", "1").strip().lower() in ("1", "true", "yes")


class LLMRouter:
    def __init__(self, providers: list[Provider], strategy: str = "failover") -> None:
        self._providers = providers
        self._strategy = strategy
        self._clients: dict[str, AsyncOpenAI] = {}

    @property
    def providers(self) -> list[Provider]:
        return list(self._providers)

    @property
    def strategy(self) -> str:
        return self._strategy

    def _get_client(self, p: Provider) -> Any:
        # Key the client cache on the full connection identity (kind + base_url +
        # api_key + api_version + timeout), NOT just p.id: if two providers ever
        # share an id but differ in endpoint/key/kind, keying on id alone would
        # silently route one through the other's client. The composite key makes
        # that misrouting impossible.
        ckey = (f"{p.kind}\x00{p.base_url}\x00{p.api_key}\x00{p.api_version}\x00{p.timeout_s}"
                f"\x00{p.ca_bundle}\x00{p.tls_verify}")
        if ckey not in self._clients:
            self._clients[ckey] = self._build_client(p)
        return self._clients[ckey]

    def _build_client(self, p: Provider) -> Any:
        """Client factory — dispatch on provider kind. New protocols plug in here
        without touching chat_completion / streaming (both call chat.completions,
        which every kind's client exposes)."""
        # 只有配了 CA / 关了校验才传 http_client，其余供应商行为不变。
        tls = build_http_client(p.ca_bundle, p.tls_verify, who=p.id)
        extra: dict[str, Any] = {"http_client": tls} if tls is not None else {}
        if p.kind == "openai":
            return AsyncOpenAI(
                api_key=p.api_key,
                base_url=p.base_url,
                timeout=p.timeout_s,
                # SDK 默认 max_retries=2：一次 timeout_s 超时会再原样重试两次，
                # 分诊 / 调查撞超时前要等 3×timeout_s。失败换 provider 由路由层
                # 做（failover），SDK 层不重试。
                max_retries=0,
                **extra,
            )
        if p.kind == "azure":
            # Azure routes by deployment, not model name — but the deployment is
            # passed as `model` on each chat.completions.create call (kwargs2 sets
            # model=p.model), so p.model must be the *deployment name*. base_url is
            # the resource endpoint (https://<res>.openai.azure.com). api_version
            # is mandatory: without it Azure 404s every request.
            if not p.api_version:
                raise ValueError(
                    f"azure provider '{p.id}' requires api_version "
                    "(e.g. '2024-06-01'); none set."
                )
            return AsyncAzureOpenAI(
                api_key=p.api_key,
                azure_endpoint=p.base_url,
                api_version=p.api_version,
                timeout=p.timeout_s,
                max_retries=0,
                **extra,
            )
        raise ValueError(
            f"unsupported provider kind '{p.kind}' (id={p.id}). "
            "Supported: openai, azure."
        )

    def schedule_close(self) -> None:
        """Best-effort async close of the cached HTTP clients after a router
        swap — closes the httpx connection pools instead of leaking them until
        GC. No-op (GC reclaims) when called outside a running event loop."""
        clients = list(self._clients.values())
        self._clients.clear()
        if not clients:
            return

        async def _close() -> None:
            for c in clients:
                try:
                    await c.close()
                except Exception:  # noqa: BLE001
                    pass

        try:
            asyncio.get_running_loop().create_task(_close())
        except RuntimeError:
            pass  # no running loop (sync / test context) — GC reclaims them

    @staticmethod
    def _with_reasoning(
        p: Provider, kwargs: dict[str, Any], hint: str | None,
    ) -> tuple[dict[str, Any], str | None]:
        """把调用方的推理意图翻成这家供应商的参数。返回 (kwargs, 实际档位或 None)。"""
        level = llm_reasoning.resolve(p.reasoning, hint)
        if level is None:
            return dict(kwargs), None
        family = llm_reasoning.detect_family(p.base_url, p.model, p.kind, p.reasoning_family)
        extra = llm_reasoning.params_for(family, p.model, level)
        if not extra:
            return dict(kwargs), None
        out = llm_reasoning.merge_params(kwargs, extra)
        # 思考档单独一层超时：high 在 ark 上 60–130s 一次，provider 的 timeout_s
        # 是按普通调用（NL→AQL 十几秒）定的，不能让一个值管两种活。
        if level == "high" and "timeout" not in out:
            out["timeout"] = max(p.timeout_s, _thinking_timeout_s())
        return out, level

    @staticmethod
    def _is_bad_request(e: Exception) -> bool:
        return getattr(e, "status_code", None) == 400

    @staticmethod
    async def _create(client: Any, p: Provider, kwargs: dict[str, Any]) -> Any:
        """chat.completions.create，限流（429 且不是额度用完）原地等 Retry-After
        再试一次——平台对限流一律回 Retry-After: 1，单供应商的部署等一秒就过了，
        不该直接报错。仍失败交给 failover。"""
        try:
            return await client.chat.completions.create(**kwargs)
        except Exception as e:  # noqa: BLE001
            info = classify_error(e)
            if info.category != "rate_limited":
                raise
            logger.info(
                "llm_provider_rate_limited — retrying once",
                extra={"provider": p.id, "code": info.code, "retry_after": info.retry_after,
                       "request_id": info.request_id},
            )
            await asyncio.sleep(info.retry_after)
            return await client.chat.completions.create(**kwargs)

    @staticmethod
    def _record_failure(p: Provider, e: Exception) -> str:
        desc = describe_error(e, p.id)
        p.last_fail_at = time.time()
        p.last_error = desc[:300]
        p.consec_failures += 1
        p.total_calls += 1
        p.total_failures += 1
        return desc

    @staticmethod
    def _all_failed(n: int, last_desc: str, quota_hit: bool) -> AllProvidersFailed:
        msg = f"All {n} provider(s) tried failed. Last error: {last_desc}"
        if quota_hit and "额度" not in last_desc and "Quota" not in last_desc:
            msg += " — " + output_lang.t("额度已用完，请联系管理员", "Quota exhausted. Contact your administrator")
        return AllProvidersFailed(msg)

    def _enabled_providers(self, kwargs: dict[str, Any]) -> list[Provider]:
        """Checks and prompt preparation shared by both call styles."""
        if not self._providers:
            raise ApiError("llm_not_configured", 503)
        if "messages" in kwargs:
            kwargs["messages"] = output_lang.with_directive(kwargs["messages"])
        enabled = [p for p in self._providers if p.enabled]
        if not enabled:
            raise RuntimeError(
                "No enabled LLM providers. Check llm_providers.yml or env vars."
            )
        return enabled

    @staticmethod
    def _failover(enabled: list[Provider]):
        """``ee/llm_failover.py`` when there is a second provider to try and the
        license includes it, else None: only the first enabled provider is used
        and its outage surfaces as an error."""
        if len(enabled) < 2:
            return None
        from . import feature_unlock, license_state
        if not license_state.premium_entitled("llm_failover"):
            return None
        return feature_unlock.load_ee("llm_failover")

    async def chat_completion(
        self, *, reasoning: str | None = None, **kwargs: Any,
    ) -> tuple[Any, Provider]:
        """Return (response, provider_used).

        `reasoning` 是调用方的推理意图（none / low / high / 不传），按供应商翻译；
        带了推理参数被 400 的供应商，去掉参数原地再试一次——参数猜错不该让整次
        调用失败。正文里的 <think>…</think> 在这里剥掉，调用方拿到的 content 只有答案。"""
        enabled = self._enabled_providers(kwargs)
        failover = self._failover(enabled)
        if failover is not None:
            return await failover.complete(self, enabled, kwargs, reasoning)
        try:
            return await self._complete_one(enabled[0], kwargs, reasoning), enabled[0]
        except ProviderFailed as e:
            raise self._all_failed(1, str(e), e.quota) from e.__cause__

    async def chat_completion_stream(self, *, reasoning: str | None = None, **kwargs: Any):
        """Streaming variant. Yields tuples (provider, chunk). `reasoning` 同上。"""
        enabled = self._enabled_providers(kwargs)
        failover = self._failover(enabled)
        if failover is not None:
            async for item in failover.stream(self, enabled, kwargs, reasoning):
                yield item
            return
        try:
            async for item in self._stream_one(enabled[0], kwargs, reasoning):
                yield item
        except ProviderFailed as e:
            raise self._all_failed(1, str(e), e.quota) from e.__cause__

    async def _complete_one(self, p: Provider, kwargs: dict[str, Any], reasoning: str | None) -> Any:
        """One provider, one answer. Raises ``ProviderFailed`` when another
        provider could be tried, ``LLMRequestRejected`` when none should be."""
        kwargs2, level = self._with_reasoning(p, {**kwargs, "model": p.model}, reasoning)
        start = time.perf_counter()
        try:
            client = self._get_client(p)
            try:
                resp = await self._create(client, p, kwargs2)
            except Exception as create_err:  # noqa: BLE001
                if (level is None or not self._is_bad_request(create_err)
                        or not classify_error(create_err).failover):
                    raise
                logger.warning(
                    "reasoning_params_rejected — retrying without them",
                    extra={"provider": p.id, "level": level, "error": str(create_err)[:200]},
                )
                resp = await self._create(client, p, {**kwargs, "model": p.model})
        except Exception as e:  # noqa: BLE001 — failover catches all
            duration_ms = int((time.perf_counter() - start) * 1000)
            info = classify_error(e)
            desc = self._record_failure(p, e)
            logger.warning(
                "llm_provider_failed",
                extra={
                    "provider": p.id,
                    "model": p.model,
                    "duration_ms": duration_ms,
                    "error": desc,
                    "category": info.category,
                    "request_id": info.request_id,
                    "consec_failures": p.consec_failures,
                },
            )
            if not info.failover:
                raise LLMRequestRejected(desc) from e
            raise ProviderFailed(desc, quota=info.category == "quota") from e

        duration_ms = int((time.perf_counter() - start) * 1000)
        p.last_ok_at = time.time()
        p.consec_failures = 0
        p.total_calls += 1
        logger.info(
            "llm_provider_ok",
            extra={
                "provider": p.id,
                "model": p.model,
                "duration_ms": duration_ms,
                "tags": p.tags,
                "reasoning": level,
            },
        )
        _strip_think_from_response(resp)
        return resp

    async def _stream_one(self, p: Provider, kwargs: dict[str, Any], reasoning: str | None):
        """Streaming counterpart of ``_complete_one``. ``ProviderFailed`` only
        ever comes before the first chunk; once a chunk is out we COMMIT and a
        failure surfaces as the original exception (no resume).

        正文增量里的 <think>…</think> 改道到 delta.reasoning_content（标签被切在
        两块之间也认），调用方按原样读 delta.content 就不会读到思考。
        """
        base = {**kwargs, "model": p.model, "stream": True}
        kwargs2, level = self._with_reasoning(p, base, reasoning)
        want_usage = _stream_usage_enabled()
        if want_usage:
            kwargs2["stream_options"] = {"include_usage": True}
        start = time.perf_counter()
        yielded_any = False
        splitter = llm_reasoning.ThinkSplitter()
        last_chunk: Any = None
        try:
            client = self._get_client(p)
            try:
                stream = await self._create(client, p, kwargs2)
            except Exception as create_err:  # noqa: BLE001
                # 两个可选参数（stream_options / 推理参数）都可能被某家拒。
                # 同一供应商去掉可选参数再试一次——只损失 token 计数 / 推理
                # 档位，不损失这次生成；仍失败才 failover。
                # 被平台按内容拦下的不重试——参数不是问题。
                if (not want_usage and level is None) or not classify_error(create_err).failover:
                    raise
                logger.warning(
                    "optional_params_rejected — retrying without stream_options / reasoning",
                    extra={"provider": p.id, "level": level, "error": str(create_err)[:200]},
                )
                level = None
                stream = await self._create(client, p, base)
            async for chunk in stream:
                yielded_any = True
                if _split_think_in_chunk(chunk, splitter):
                    last_chunk = chunk
                yield p, chunk
            tail = _think_tail_chunk(splitter, last_chunk)
            if tail is not None:
                yield p, tail
        except Exception as e:  # noqa: BLE001
            duration_ms = int((time.perf_counter() - start) * 1000)
            info = classify_error(e)
            desc = self._record_failure(p, e)
            logger.warning(
                "llm_provider_stream_failed",
                extra={
                    "provider": p.id,
                    "model": p.model,
                    "duration_ms": duration_ms,
                    "yielded_any": yielded_any,
                    "error": desc,
                    "category": info.category,
                    "request_id": info.request_id,
                },
            )
            if yielded_any:
                # Mid-stream failure — surface it as is, nothing to resume.
                raise
            if not info.failover:
                raise LLMRequestRejected(desc) from e
            raise ProviderFailed(desc, quota=info.category == "quota") from e

        duration_ms = int((time.perf_counter() - start) * 1000)
        p.last_ok_at = time.time()
        p.consec_failures = 0
        p.total_calls += 1
        logger.info(
            "llm_provider_stream_ok",
            extra={
                "provider": p.id,
                "model": p.model,
                "duration_ms": duration_ms,
                "tags": p.tags,
                "reasoning": level,
            },
        )

    def status(self) -> dict[str, Any]:
        return {
            "strategy": self._strategy,
            "providers": [
                {
                    "id": p.id,
                    "model": p.model,
                    "kind": p.kind,
                    "api_version": p.api_version,
                    "base_url": p.base_url,
                    "enabled": p.enabled,
                    "tags": p.tags,
                    # Masked key — last 4 chars only, for UI display.
                    # The real key NEVER leaves the gateway.
                    "api_key_last4": p.api_key[-4:] if p.api_key else "",
                    "timeout_s": p.timeout_s,
                    "reasoning": p.reasoning,
                    "reasoning_family": p.reasoning_family,
                    "ca_bundle": p.ca_bundle,
                    "tls_verify": p.tls_verify,
                    "consec_failures": p.consec_failures,
                    "total_calls": p.total_calls,
                    "total_failures": p.total_failures,
                    "last_ok_at": p.last_ok_at or None,
                    "last_fail_at": p.last_fail_at or None,
                    "last_error": p.last_error[:200] if p.last_error else "",
                }
                for p in self._providers
            ],
        }


def _as_bool(value: Any, default: bool) -> bool:
    """YAML / JSON 里的布尔：`false` / "false" / "0" / "no" 都是假，没填用默认。"""
    if value is None or value == "":
        return default
    if isinstance(value, str):
        return value.strip().lower() not in ("0", "false", "no", "off")
    return bool(value)


def config_path() -> Path:
    raw = os.environ.get("RST_LLM_CONFIG", "").strip()
    return Path(raw) if raw else DEFAULT_CONFIG


def _from_yaml(path: Path) -> LLMRouter:
    raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    if not isinstance(raw, dict) or "providers" not in raw:
        # 文件在但没有 providers 段：这是「设置 → 向量化」保存后的常态 ——
        # save_embedding 只写 embedding: 段。原来这里把它当成「配了 0 个供应商」，
        # 于是配好 LLM_API_KEY/LLM_MODEL 的部署一重启就 "No LLM providers
        # configured"。没这段就当文件不存在，回落到 env；
        # 显式 `providers: []` 仍然是「故意不配」。
        logger.info("llm_providers_file_without_providers — falling back to env",
                    extra={"path": str(path)})
        return _from_env()
    raw_providers = raw.get("providers") or []
    routing = raw.get("routing") or {}
    strategy = (routing.get("strategy") or "failover").strip().lower()
    if strategy != "failover":
        logger.warning(
            f"strategy '{strategy}' not yet supported, defaulting to failover"
        )
        strategy = "failover"

    providers: list[Provider] = []
    seen_ids: set[str] = set()
    for entry in raw_providers:
        pid = entry.get("id")
        if not pid:
            logger.warning("provider entry missing 'id', skipping")
            continue
        if pid in seen_ids:
            # Duplicate id — the status/health UI keys on id and a later edit
            # would be ambiguous. Keep the first, skip the rest.
            logger.warning(f"duplicate provider id '{pid}', skipping later entry")
            continue
        seen_ids.add(pid)

        api_key_env = (entry.get("api_key_env") or "").strip()
        api_key = (entry.get("api_key") or "").strip()
        if api_key_env and not api_key:
            api_key = os.environ.get(api_key_env, "").strip()
        if not api_key:
            logger.warning(
                f"provider '{pid}' has no api_key (env '{api_key_env}' empty / missing). "
                "Skipping."
            )
            continue

        base_url = (entry.get("base_url") or "").strip()
        if not base_url:
            logger.warning(f"provider '{pid}' has no base_url, skipping")
            continue
        model = (entry.get("model") or "").strip()
        if not model:
            logger.warning(f"provider '{pid}' has no model, skipping")
            continue

        providers.append(Provider(
            id=pid,
            base_url=base_url,
            api_key=api_key,
            model=model,
            kind=(entry.get("kind") or "openai").strip().lower(),
            api_version=(entry.get("api_version") or "").strip(),
            timeout_s=float(entry.get("timeout_s", 180.0)),
            enabled=bool(entry.get("enabled", True)),
            tags=list(entry.get("tags") or []),
            reasoning=llm_reasoning.normalize_mode(entry.get("reasoning")),
            reasoning_family=llm_reasoning.normalize_family(entry.get("reasoning_family")),
            ca_bundle=str(entry.get("ca_bundle") or "").strip(),
            tls_verify=_as_bool(entry.get("tls_verify"), True),
        ))
        if not providers[-1].tls_verify:
            logger.warning(
                "llm_tls_verify_disabled — provider 关闭了 TLS 证书校验，只应在内网排障时使用",
                extra={"provider": pid, "base_url": base_url},
            )

    logger.info(
        "llm_providers_loaded",
        extra={
            "source": "yaml",
            "path": str(path),
            "count": len(providers),
            "enabled": sum(1 for p in providers if p.enabled),
        },
    )
    return LLMRouter(providers, strategy=strategy)


def _from_env() -> LLMRouter:
    """Backward-compat: build a single-provider router from LLM_* env vars."""
    api_key = os.environ.get("LLM_API_KEY", "").strip()
    model = os.environ.get("LLM_MODEL", "").strip()
    base_url = os.environ.get("LLM_BASE_URL", "").strip()

    if not api_key or not model:
        logger.warning(
            "llm_providers_unconfigured — No llm_providers.yml AND no LLM_API_KEY/LLM_MODEL env. "
            "Gateway has no LLM — /api/generate etc. will 500."
        )
        return LLMRouter([])

    # No built-in endpoint: prompts go only where the operator points them.
    if not base_url:
        logger.error(
            "llm_base_url_missing — LLM_BASE_URL is not set. There is no built-in LLM "
            "endpoint; set LLM_BASE_URL in .env or configure providers in the UI."
        )
        return LLMRouter([])

    timeout_s = float(os.environ.get("LLM_TIMEOUT_S", "180") or "180")
    p = Provider(
        id="default",
        base_url=base_url,
        api_key=api_key,
        model=model,
        timeout_s=timeout_s,
        tags=["env-default"],
        reasoning=llm_reasoning.normalize_mode(os.environ.get("LLM_REASONING")),
    )
    logger.info(
        "llm_providers_loaded",
        extra={"source": "env", "count": 1, "enabled": 1},
    )
    return LLMRouter([p])


def load_router() -> LLMRouter:
    cfg = config_path()
    if cfg.exists():
        try:
            return _from_yaml(cfg)
        except Exception as e:  # noqa: BLE001
            logger.error(
                f"failed to load llm_providers.yml at {cfg}: {e}. "
                "Falling back to env vars."
            )
    return _from_env()


_router: LLMRouter | None = None


def _thinking_timeout_s() -> float:
    """reasoning=high 调用的超时下限（秒）。RST_LLM_THINKING_TIMEOUT_S，默认 600。"""
    try:
        return float(os.environ.get("RST_LLM_THINKING_TIMEOUT_S", "600") or "600")
    except ValueError:
        return 600.0


def get_router() -> LLMRouter:
    global _router
    if _router is None:
        _router = load_router()
    return _router


def reset() -> None:
    """Force reload (e.g., after editing llm_providers.yml). Used by /api/llm/reload
    and save_providers."""
    global _router
    old = _router
    _router = None
    if old is not None:
        old.schedule_close()
    # A different provider/model can answer the same question differently, so the
    # memoised NL→DSL results are no longer trustworthy after a provider change.
    try:
        from . import response_cache
        response_cache.clear()
    except Exception:  # noqa: BLE001
        pass


def save_providers(providers_payload: list[dict[str, Any]]) -> dict[str, Any]:
    """Persist a provider list to llm_providers.yml and reload the router.

    Each entry in `providers_payload` may set `api_key` directly. If `api_key`
    is empty AND a provider with the same `id` already exists in the current
    router, the existing key is preserved — this is how "edit but don't
    re-enter the key" works on the UI side.

    Returns the new `status()` after reload.
    """
    cfg = config_path()
    cfg.parent.mkdir(parents=True, exist_ok=True)

    # Build id → existing key map for "leave blank to keep" UX.
    existing_keys: dict[str, tuple[str, str]] = {}
    try:
        for p in get_router()._providers:
            if p.api_key:
                existing_keys[p.id] = (p.api_key, p.base_url)
    except Exception:  # noqa: BLE001
        # Brand-new install with no router yet — fine.
        pass

    cleaned: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for entry in providers_payload:
        pid = (entry.get("id") or "").strip()
        if not pid:
            raise ValueError("provider missing 'id'")
        if pid in seen_ids:
            raise ValueError(f"duplicate provider id '{pid}' — ids must be unique")
        seen_ids.add(pid)
        base_url = (entry.get("base_url") or "").strip()
        if not base_url:
            raise ValueError(f"provider '{pid}' missing 'base_url'")
        # URL validation — previously a malformed base_url was silently
        # accepted and only blew up later inside httpx on the first /generate.
        from urllib.parse import urlparse
        _p = urlparse(base_url)
        if _p.scheme not in ("http", "https") or not _p.hostname:
            raise ValueError(output_lang.t(
                f"provider '{pid}' base_url 不合法：{base_url!r}。"
                f"必须是 http:// 或 https:// 开头的完整 URL",
                f"provider '{pid}' has an invalid base_url: {base_url!r}. "
                f"It must be a full URL starting with http:// or https://",
            ))
        model = (entry.get("model") or "").strip()
        if not model:
            raise ValueError(f"provider '{pid}' missing 'model'")
        api_key = (entry.get("api_key") or "").strip()
        if not api_key and pid in existing_keys:
            # Try to inherit from current router state — but only for the same
            # endpoint. A blank key plus a new base_url would otherwise hand the
            # stored key to whatever host was typed in.
            old_key, old_url = existing_keys[pid]
            _o = urlparse(old_url)
            if ((_p.scheme, (_p.hostname or "").lower(), _p.port)
                    != (_o.scheme, (_o.hostname or "").lower(), _o.port)):
                raise ApiError("secret_reentry_required")
            api_key = old_key
        if not api_key:
            raise ValueError(
                f"provider '{pid}' has no api_key (none provided and none on file)"
            )
        kind = (entry.get("kind") or "openai").strip().lower()
        api_version = (entry.get("api_version") or "").strip()
        # Azure without api_version 404s every call — reject at save time, not at
        # first /generate, so the misconfig surfaces on the settings screen.
        if kind == "azure" and not api_version:
            raise ValueError(
                f"provider '{pid}' kind=azure requires 'api_version' (e.g. '2024-06-01')"
            )
        ca_bundle = validate_ca_bundle(str(entry.get("ca_bundle") or ""), f"provider '{pid}'")
        tls_verify = _as_bool(entry.get("tls_verify"), True)
        reasoning_family = llm_reasoning.normalize_family(entry.get("reasoning_family"))
        cleaned.append({
            "id": pid,
            "enabled": bool(entry.get("enabled", True)),
            "kind": kind,
            "base_url": base_url,
            "api_key": api_key,
            "model": model,
            # api_version is Azure-only but harmless to persist for other kinds
            # (loader ignores it). Omit when empty to keep openai entries clean.
            **({"api_version": api_version} if api_version else {}),
            # `or` (not a default arg) so an explicit `timeout_s: null` in the
            # payload falls back to 180 instead of float(None) → TypeError → 500.
            "timeout_s": float(entry.get("timeout_s") or 180.0),
            "tags": list(entry.get("tags") or []),
            "reasoning": llm_reasoning.normalize_mode(entry.get("reasoning")),
            # 下面三个都是默认值就不写，普通供应商的条目保持原样。
            **({"reasoning_family": reasoning_family} if reasoning_family else {}),
            **({"ca_bundle": ca_bundle} if ca_bundle else {}),
            **({"tls_verify": False} if not tls_verify else {}),
        })

    # Preserve any existing top-level `embedding:` section — the embedding GUI
    # config lives in the same file and must survive a providers save.
    existing_embedding = None
    if cfg.exists():
        try:
            prev = yaml.safe_load(cfg.read_text(encoding="utf-8")) or {}
            existing_embedding = prev.get("embedding")
        except Exception:  # noqa: BLE001
            existing_embedding = None

    payload: dict[str, Any] = {"providers": cleaned, "routing": {"strategy": "failover"}}
    if isinstance(existing_embedding, dict):
        payload["embedding"] = existing_embedding
    cfg.write_text(yaml.safe_dump(payload, sort_keys=False, allow_unicode=True), encoding="utf-8")
    logger.info(
        "llm_providers_saved",
        extra={"path": str(cfg), "count": len(cleaned)},
    )
    reset()
    return get_router().status()


async def probe_provider(entry: dict[str, Any]) -> dict[str, Any]:
    """「测试连接」：拿表单里（未保存）的值 GET {base_url}/models。

    200 = 地址、Key、授权都通了；返回的模型列表（只列这把 Key 能用的公开名 /
    别名）给界面做下拉。从不写盘、不进路由缓存。留空 Key 只在同一 id、同一主机
    时沿用已存的 Key（和 save_providers 同一道闸）。
    """
    from urllib.parse import urlparse

    pid = (entry.get("id") or "").strip()
    base_url = (entry.get("base_url") or "").strip()
    _p = urlparse(base_url)
    if _p.scheme not in ("http", "https") or not _p.hostname:
        return {"ok": False, "error": output_lang.t(
            "Base URL 不合法，必须是 http:// 或 https:// 开头的完整 URL",
            "Invalid Base URL. It must be a full URL starting with http:// or https://",
        )}
    api_key = (entry.get("api_key") or "").strip()
    if not api_key and pid:
        old = next((p for p in get_router().providers if p.id == pid and p.api_key), None)
        if old is not None:
            _o = urlparse(old.base_url)
            if ((_p.scheme, (_p.hostname or "").lower(), _p.port)
                    != (_o.scheme, (_o.hostname or "").lower(), _o.port)):
                raise ApiError("secret_reentry_required")
            api_key = old.api_key
    if not api_key:
        return {"ok": False, "error": output_lang.t("API Key 必填", "API key is required")}
    try:
        ca_bundle = validate_ca_bundle(str(entry.get("ca_bundle") or ""), "CA")
    except ValueError as e:
        return {"ok": False, "error": str(e)}
    p = Provider(
        id=pid or "probe",
        base_url=base_url,
        api_key=api_key,
        model=(entry.get("model") or "").strip() or "-",
        kind=(entry.get("kind") or "openai").strip().lower(),
        api_version=(entry.get("api_version") or "").strip(),
        timeout_s=15.0,
        ca_bundle=ca_bundle,
        tls_verify=_as_bool(entry.get("tls_verify"), True),
    )
    client: Any = None
    try:
        client = LLMRouter([p])._build_client(p)
        page = await client.models.list()
        models = sorted({str(getattr(m, "id", "") or "") for m in getattr(page, "data", [])} - {""})
    except Exception as e:  # noqa: BLE001
        info = classify_error(e)
        logger.warning(
            "llm_provider_probe_failed",
            extra={"provider": p.id, "base_url": base_url, "category": info.category,
                   "request_id": info.request_id, "error": str(e)[:200]},
        )
        return {"ok": False, "error": describe_error(e, p.id), "request_id": info.request_id or None}
    finally:
        if client is not None:
            try:
                await client.close()
            except Exception:  # noqa: BLE001
                pass
    model = (entry.get("model") or "").strip()
    return {
        "ok": True,
        "models": models,
        # 填了模型名就顺便告诉界面它在不在这把 Key 的可用列表里。
        "model_listed": (model in models) if model and models else None,
        "tls_verify": p.tls_verify,
    }

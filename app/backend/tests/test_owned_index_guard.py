# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
"""产品自有索引的硬拒绝（index_whitelist.blocked_owned）。

背景：`IndexWhitelist.is_allowed` 在 patterns 为空时**恒返回 True**，而
`RST_INDEX_WHITELIST` 在 docker-compose.prod.yml 里的默认值就是空。也就是说在
默认部署上 `_check_index` 形同虚设 —— 任何登录账号都能把 `/api/execute` 指向
产品自己的存储：别人的查询历史和偏好、审计索引、通知配置文档（里面存着明文的
webhook_url）。同一条路也是 prompt injection 在 agentic 循环里的唯一落点。

所以自有索引这道闸必须和白名单无关。这里钉住三件事：
  1. 自有索引被挡住，精确名和通配都挡；
  2. 客户自己的数据源**不受影响** —— 尤其 `.alerts-security.*`，它是点号开头
     但属于客户，正是这个产品要读的东西。按点号前缀一刀切会直接打断告警功能；
  3. ES 的逗号多索引语法不能用来夹带。
"""
import sys
from pathlib import Path

_APP = Path(__file__).resolve().parent.parent.parent  # .../app
if str(_APP) not in sys.path:
    sys.path.insert(0, str(_APP))

import pytest  # noqa: E402

from backend import index_whitelist  # noqa: E402


@pytest.fixture
def owned(monkeypatch):
    """固定一组自有索引，别让测试跟着真实解析器的取值漂移。"""
    names = {".rst_copilot_userstate", ".rst_copilot_audit", "baseline-rules"}
    monkeypatch.setattr(index_whitelist.owned_indices, "owned_index_names", lambda: names)
    return names


@pytest.mark.parametrize(
    "index",
    [
        ".rst_copilot_userstate",
        "baseline-rules",
        ".rst_copilot_*",          # 通配同样要挡
        "*",                       # 「查全部」会扫到自有存储
        "baseline-*",
    ],
)
def test_owned_indices_are_blocked(owned, index):
    assert index_whitelist.blocked_owned(index) is not None


@pytest.mark.parametrize(
    "index",
    [
        "logs-nginx.access-default",
        "logs-*",
        # 客户的 Kibana 告警：点号开头，但是数据源不是内部存储。
        ".alerts-security.alerts-default",
        ".alerts-security.alerts-*",
        "kibana_sample_data_logs",
    ],
)
def test_customer_data_is_not_blocked(owned, index):
    assert index_whitelist.blocked_owned(index) is None


def test_comma_list_cannot_smuggle_an_owned_index(owned):
    """ES 把 index 当成逗号分隔的多索引列表。合法索引后面挂一个自有索引，
    整条请求都要被拒，不能只看第一段。"""
    assert index_whitelist.blocked_owned("logs-*,.rst_copilot_userstate") is not None


def test_include_exclude_prefix_is_stripped(owned):
    """`+` / `-` 是 ES 的包含排除前缀，不能用来绕过名字比对。"""
    assert index_whitelist.blocked_owned("+baseline-rules") is not None


def test_guard_is_independent_of_the_whitelist(owned, monkeypatch):
    """白名单为空（也就是默认部署）时这道闸照样生效 —— 这是它存在的全部理由。"""
    monkeypatch.setattr(index_whitelist, "_singleton", index_whitelist.IndexWhitelist([]))
    assert index_whitelist.get().is_allowed(".rst_copilot_userstate") is True
    assert index_whitelist.blocked_owned(".rst_copilot_userstate") is not None


def test_no_owned_indices_resolved_means_no_block(monkeypatch):
    """解析器全挂掉时返回空集合，这时候不该把所有查询都拒掉 —— 那是把一个
    读不到配置的故障放大成整个产品不可用。"""
    monkeypatch.setattr(index_whitelist.owned_indices, "owned_index_names", lambda: set())
    assert index_whitelist.blocked_owned("anything") is None


@pytest.mark.parametrize("index", [
    "<.rst_copilot_userstate>",          # ES date math resolves to the real index
    "<.rst_copilot_audit-{now/d}>",
    "<.rst_copilot_x-{unbalanced>",
    ".rst_copilot_solutions",            # not in the resolver list before 2026-10-02
    ".rst_copilot_kb",
    ".rst_copilot_identities",
    ".rst_copilot_some_future_index",    # whole prefix is refused
])
def test_owned_indices_cannot_be_reached_by_other_spellings(index):
    assert index_whitelist.blocked_owned(index)


def test_customer_date_math_index_still_allowed():
    assert index_whitelist.blocked_owned("<logs-{now/d{yyyy.MM.dd|+12:00}}>") is None


@pytest.mark.parametrize("index", ["", " ", ",", "_all", "logs-*,_all"])
def test_all_indices_spellings_are_blocked(owned, index):
    """空串（客户端发成 /_search）和 `_all` 在 ES 里都是全部索引，自有索引也在内。
    2026-12-22 审计在真 ES 8.12 上用 `/api/execute {"index":"_all"}` 读到过通知配置。"""
    assert index_whitelist.blocked_owned(index)


@pytest.mark.parametrize("index", [
    ".ds-.rst_copilot_audit-2026.12.22-000001",  # 审计开 ILM 后的底层索引
    ".ds-*",
    ".d*",
    ".ds-baseline-rules-2026.12.22-000001",
    # 通配后面带真实日期或序号（2026-12-27 审查，1.3.0 会放行）。
    ".ds-*-000001",
    ".ds-*-2026.12*",
    ".ds-.rst*-000001",
    ".ds-base*-000001",
    ".d*-000001",
    ".*-000001",
    ".r*2026*",
    "logs-*,.ds-*-000001",
    # ES 9 的数据流选择器。
    ".rst*::data",
    ".ds-*-000001::data",
    "baseline-rules::data",
    "*::data",
])
def test_data_stream_backing_indices_are_blocked(owned, index):
    assert index_whitelist.blocked_owned(index)


def test_customer_data_stream_backing_index_allowed(owned):
    assert index_whitelist.blocked_owned(".ds-logs-system.security-default-2026.12.22-000001") is None

@pytest.mark.parametrize("index", [
    ".ds-logs-*-000001",
    ".ds-logs-*-2026.12*",
    ".internal.alerts-security.alerts-default-*",
    "*-2026.12*",
])
def test_customer_wildcards_with_dates_still_allowed(owned, index):
    assert index_whitelist.blocked_owned(index) is None


_WILD_CLUSTER = [
    "logs-*:x", "logs-*:logs-*", "*:x", "logs-*:", "logs-*::data", "-zz*:*", "logs-app,zz*:x",
    "<logs-*>:x", "<logs-*-{now/d{yyyy.MM.dd|+12:00}}>",
]


@pytest.mark.parametrize("index", _WILD_CLUSTER)
def test_wildcard_remote_cluster_is_blocked(owned, index):
    """冒号前带通配、又没匹配到远程集群时，ES 会查全部本地索引（2026-12-27，
    真 ES 8.12 / 9.5 上用 `logs-*:x` 读到过用户状态和通知配置）。"""
    assert index_whitelist.blocked_owned(index)
    assert not index_whitelist.IndexWhitelist(["logs-*", "<logs-*", "*"]).is_allowed(index)


def test_named_remote_cluster_still_allowed(owned):
    assert index_whitelist.blocked_owned("prod-eu:logs-*") is None
    assert index_whitelist.IndexWhitelist(["prod-eu:logs-*"]).is_allowed("prod-eu:logs-*")

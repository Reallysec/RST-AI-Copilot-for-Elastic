<p align="center">
  <img src="app/frontend/public/product-mark.svg" width="96" height="96" alt="RST AI Copilot for Elastic">
</p>

<h1 align="center">RST AI Copilot for Elastic</h1>

<p align="center">
  <b>用自然语言问你的 Elastic 日志。</b><br>
  接在你已有的 Elasticsearch® / Kibana® 上的私有化 AI 安全运营助手：<br>
  智能查询、告警分诊与调查、检测规则生成。开源、只读、可离网部署，大模型由你自带。
</p>

<p align="center">
  <a href="https://github.com/reallysec/RST-AI-Copilot-for-Elastic/releases"><img src="https://img.shields.io/github/v/release/reallysec/RST-AI-Copilot-for-Elastic?label=release&color=00BFB3" alt="最新版本"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-1BA9F5" alt="许可证：AGPL-3.0"></a>
  <img src="https://img.shields.io/badge/Elasticsearch-8.x_%7C_9.x-005571?logo=elasticsearch&logoColor=white" alt="Elasticsearch 8.x 和 9.x">
  <img src="https://img.shields.io/badge/deploy-Docker-2496ED?logo=docker&logoColor=white" alt="Docker 部署">
  <a href="https://reallysec.com/docs/elastic-ai-copilot"><img src="https://img.shields.io/badge/docs-reallysec.com-343741" alt="文档"></a>
</p>

<p align="center">
  <a href="README.md">English</a> · <b>简体中文</b> · <a href="https://reallysec.com/docs/elastic-ai-copilot">文档</a> · <a href="https://github.com/reallysec/RST-AI-Copilot-for-Elastic/releases">下载</a> · <a href="https://github.com/reallysec/RST-AI-Copilot-for-Elastic/issues">报告问题</a>
</p>

<p align="center">
  <img src=".github/assets/chat-result.zh.png" alt="智能查询：问题、生成的 DSL 和结果表" width="92%">
</p>

## 为什么选 RST AI Copilot for Elastic

- **直接用你现有的 ELK。** 一个 Docker 网关，接在已有的 Elasticsearch 和 Kibana 旁边。不新建数据存储、不装采集端，日志和安全告警就在原处读取。
- **设计上只读。** 每条生成的查询在执行前都校验为只读。网关只写自己的 `.rst_copilot_*` 索引，索引白名单限定模型能查的范围。
- **数据留在你的网络里。** 字段脱敏在数据发给模型之前完成。大模型可以接火山方舟、任意 OpenAI 兼容端点，或自建 vLLM / Ollama 实现完全离网。
- **每一步都可追溯。** 每次登录、查询、模型调用、设置变更都是一条可检索的审计事件。

## 快速开始

需要一台 Linux 主机（Docker Engine 24+、Compose v2），能访问 Elasticsearch 8.x 或 9.x，一个 OpenAI 兼容的大模型端点，以及一个给分析师用的域名或 IP（[完整系统要求](https://reallysec.com/docs/elastic-ai-copilot/install/requirements)）。

一条命令安装：

```bash
curl -fsSL https://github.com/reallysec/RST-AI-Copilot-for-Elastic/releases/latest/download/install.sh | sudo bash
```

脚本下载最新的交付包，校验 SHA-256，解压到 `/opt/rst-ai-copilot-for-elastic` 后执行 `deploy.sh`。不需要账号、注册或激活。离网主机可以在有网的机器上加 `--download-only` 下载，再把交付包拷过去。

也可以从 [Releases](https://github.com/reallysec/RST-AI-Copilot-for-Elastic/releases) 手动下载交付包，然后：

```bash
sha256sum -c RST-AI-Copilot-for-Elastic-<版本>.tar.gz.sha256
tar xzf RST-AI-Copilot-for-Elastic-<版本>.tar.gz
cd RST-AI-Copilot-for-Elastic-<版本> && ./deploy.sh
```

`deploy.sh` 不问任何问题：加载镜像，生成密钥和 `admin` 口令，在 Caddy TLS 后面起整个栈，最后打印访问地址和口令。打开 `https://<域名或 IP>/v2/` 登录，再在网页里配置 Elasticsearch 连接和大模型。

证书默认由 Caddy 内置 CA 签发，不管填的是 IP 还是域名都是自签名证书，浏览器会提示不安全，信任它的根证书即可。要用自己的证书或 Let's Encrypt，在 `.env` 里设 `CADDY_TLS`（见部署文档）。

升级、回滚、备份、SSO、Elasticsearch 权限、全部 `.env` 项：[安装文档](https://reallysec.com/docs/elastic-ai-copilot/install/deploy)。

不用官方安装包、从源码构建镜像：

```bash
docker build --build-arg BACKEND_STAGE=backend-plain -t rst-copilot .
```

## 功能

以下能力全部开源，不限用户数、查询量、告警量和模型调用次数。模型由你自带。

- **智能查询**：自然语言生成 Elasticsearch DSL，只读校验、试跑、聚合表 / 明细表、多轮追问。
- **结果为空的诊断**：指出时间窗不对、条件卡住、索引选错或多源未命中。
- **实时告警**：轮询 `.alerts-security` 或接 Kibana webhook，逐条摘要、分组、处置状态。
- **告警分诊**：按意图和主体聚簇，由模型评严重度、判误报。
- **告警调查**：收集告警前后的上下文，给出时间线、MITRE ATT&CK 映射、受影响资产和处置建议。
- **检测规则生成**：KQL、EQL 和阈值规则草稿，带 ATT&CK 映射，导出为 `.ndjson`，由你自己部署。
- **平台巡检**：AI 解读 Elastic 集群体检结果。
- **报表**：按需生成运营日报、周报、月报并存档。
- **安全态势**：态势总览、本地审计留痕。
- **账号**：本地用户，管理员、分析员、只读三种角色。
- **给模型的上下文**：字段字典、处置手册知识库（RAG）、资产台账、基于 osquery 的等保 2.0 / CIS 基线。
- **隐私控制**：字段脱敏三档（云端 / 私有 / 离网）、按任务分级的推理强度。
- **通知**：飞书、钉钉、企业微信、Teams、Slack、邮件。

<table>
  <tr>
    <td><img src=".github/assets/alerts.zh.png" alt="实时告警"></td>
    <td><img src=".github/assets/posture.zh.png" alt="安全态势"></td>
  </tr>
</table>

<table>
  <tr>
    <td><img src=".github/assets/triage-result-table.zh.png" alt="分诊队列"></td>
    <td><img src=".github/assets/rules-result.zh.png" alt="生成的检测规则"></td>
  </tr>
</table>

## 企业版

适合想让 AI 多干些活，或需要接入公司现有体系的团队：

| | 开源版 | 企业版 |
|---|:---:|:---:|
| [功能](#功能)一节的全部能力 | ✅ | ✅ |
| **自主调查**：AI 多轮检索取证 | — | ✅ |
| **事件报告**和**定时报表** | — | ✅ |
| **单点登录**（OIDC）、**审计转发**到 SIEM、**多模型自动切换** | — | ✅ |
| **离线激活许可证**、多个节点 | — | ✅ |
| 授权 | AGPL-3.0 | 商业许可，无 AGPL 义务 |

官方安装包里已经带有编译后的企业版模块，默认锁定。管理员在「产品激活」页激活许可证即可解锁，不用重装，也不用迁移数据。[申请 14 天试用](https://console.reallysec.com) · [版本对比](EDITIONS.zh-CN.md)

<p align="center">
  <img src=".github/assets/alerts-investigate-1.zh.png" alt="调查报告" width="92%">
</p>

**我们的承诺：** 已经开源的功能不会移回企业版，开源版也不会加用户数、查询量、告警量或模型调用量的限制。[全文](EDITIONS.zh-CN.md#开源承诺)

## 架构与数据边界

<p align="center">
  <img src=".github/assets/arch.zh.svg" alt="架构" width="92%">
</p>

- 入站只有分析师浏览器的 443。出站：大模型端点、你的 Elasticsearch / Kibana，以及每天向 GitHub 查一次新版本（`RST_UPDATE_CHECK=0` 可关闭）。只有在线激活的企业版许可证才会连接 `license.reallysec.com`。
- 对你的索引只读；索引白名单限定模型能查的范围。
- 字段脱敏在数据发给模型之前完成；离网模式不出网。
- 每次登录、查询、模型调用、设置变更都是一条审计事件（`.rst_copilot_audit`），企业版可转发到外部 SIEM。

## 支持的版本

| 组件 | 支持情况 |
|---|---|
| Elasticsearch / Kibana | 8.x 与 9.x，在 8.12 和 9.5 上验证。不支持 7.x |
| 大模型端点 | 火山方舟、任意 OpenAI 兼容 API、自建 vLLM / Ollama |
| 主机 | Linux，Docker Engine 24+ 与 Docker Compose v2 |

## 支持

- **新版本和安全修复通知**：在本仓库点 Watch › Custom，勾选 Releases 和 Security alerts。
- **使用问题和缺陷**：提交 [issue](https://github.com/reallysec/RST-AI-Copilot-for-Elastic/issues)。
- **安全漏洞**：请不要公开提 issue，按[安全策略](https://github.com/reallysec/RST-AI-Copilot-for-Elastic/security/policy)报告。
- **参与贡献**：见[贡献指南](https://github.com/reallysec/RST-AI-Copilot-for-Elastic/blob/main/CONTRIBUTING.md)。

## 许可证

本仓库的代码以 [GNU AGPL-3.0](LICENSE)（AGPL-3.0-only）授权。官方安装包里的企业版模块不开源，适用[商业许可](LICENSE-COMMERCIAL.md)；付费客户还可以依据商业许可使用核心部分，不承担 AGPL 义务。第三方组件见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。「RST」「Reallysec」「斯普朗克」和产品标识是[商标](https://github.com/reallysec/RST-AI-Copilot-for-Elastic/blob/main/TRADEMARKS.md)。

Elastic、Elasticsearch 和 Kibana 是 Elasticsearch B.V. 在美国及其他国家/地区的注册商标。RST AI Copilot for Elastic 是独立产品，与 Elasticsearch B.V. 或 Elastic N.V. 不存在隶属、认可或赞助关系；提及这些名称仅用于说明本产品所适配的平台。

© 安徽斯普朗克信息技术有限公司（Anhui Reallysec Information Technology Ltd.）

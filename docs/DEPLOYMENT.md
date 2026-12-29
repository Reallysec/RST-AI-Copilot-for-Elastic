# 部署文档 — RST AI Copilot for Elastic

面向实施 / 运维。从零到可用的完整流程,已在干净 Ubuntu 主机全链路验证。
本文是**权威部署指南**;备份细节见 [`BACKUP.md`](BACKUP.md),许可证见
[`LICENSE`](../LICENSE)（开源核心，AGPL-3.0）和 [`LICENSE-COMMERCIAL.md`](../LICENSE-COMMERCIAL.md)（企业版功能）。English: [`DEPLOYMENT.en.md`](DEPLOYMENT.en.md)。

---

## 1. 概览

- **形态**:仅 Docker。多服务栈,license 强制模块已 Cython 编译进镜像。
- **不带 ES**:连接客户**已有的 Elasticsearch / Kibana 8.x 或 9.x**(PoC 可选自带 ES + Kibana)。
- **版本**:同一个交付包。不激活即免费的开源版,不限用户数;企业版许可证增加自主调查、事件报告、
  定时报表、SSO、审计转发、多模型切换和离线激活。试用为 14 天企业版全功能。
- **默认单副本、网关自带登录**;多用户见 §12。

```
分析师浏览器 ──HTTPS(443)──▶  Caddy 反代  ──HTTP(内网)──▶  AI 网关(FastAPI)
                             TLS + 登录                        │
                                                               ├─▶ 大模型端点(火山方舟 / 自建 LLM):443
                                                               ├─▶ 客户 Elasticsearch:9200 / Kibana:5601
                                                               └─▶ license.reallysec.com:443（激活/心跳/更新）
```

容器:`rst-ai-copilot-for-elastic-gateway`、`rst-ai-copilot-for-elastic-caddy`。

---

## 2. 系统要求与支持矩阵

| 项 | 要求 |
|---|---|
| 操作系统 | x86_64 Linux:Ubuntu 20.04 / 22.04 / 24.04、RHEL / CentOS 8+、麒麟、统信等能跑 Docker 24+ 的发行版。`install.sh` 只支持 Linux |
| 运行时 | Docker Engine **24+** 与 Docker Compose **v2**(`docker compose` 插件;旧版 `docker-compose` 不支持),bash 4+。`deploy.sh` 预检这两项 |
| CPU / 内存 | 连客户 ELK:2 vCPU / 4 GB 起(网关容器上限默认 2 CPU / 2 GB,见 `RST_GATEWAY_CPUS` / `RST_GATEWAY_MEM`);自带 ES + Kibana:4 vCPU / 8 GB 起 |
| 磁盘 | 20 GB+(镜像与状态);自带 ES 另算数据量,升级 ELK 时备份要再占一份 |
| Elasticsearch / Kibana | **8.x 和 9.x**(已在 8.12 与 9.5 上验证);不支持 7.x。网关主机网络可达 |
| LLM | `LLM_API_KEY` / `LLM_BASE_URL` / `LLM_MODEL`:火山方舟、任意 OpenAI 兼容端点、自建 vLLM / Ollama |
| 访问名 | **域名或 IP** 均可(见 §3);证书默认自签名 |
| License | 开源版不需要;企业版在界面上激活(§9) |

---

## 3. 防火墙:端口与域名

**入站**（放通到网关主机）：

| 端口 | 协议 | 来源 | 用途 |
|---|---|---|---|
| 443 | TCP | 分析师网段 | `https://<域名>/v2/` —— 唯一入口 |
| 80 | TCP | 分析师网段 | HTTP→HTTPS 跳转（可选） |

> 网关 8000 / ES 9200 / Kibana 5601 **不对外**——prod 栈里只在内部网络。
> 云主机记得在**安全组**同步放通 443（本机 ufw/iptables 之外）。

**出站**（网关主机需能访问）：

| 目标 | 端口 | 用途 | 必需 |
|---|---|---|---|
| `license.reallysec.com` | 443 | 激活 + 心跳（有许可时） | ✅ |
| `updates.reallysec.com` | 443 | 可选的更新站（腾讯云 COS）：默认不用，设了 `RST_UPDATE_MIRROR_URL` 才连 | — |
| `github.com`、`release-assets.githubusercontent.com` | 443 | 在线更新：每天检查一次新版本、下载交付包（所有版本） | 用在线更新时 |
| 大模型端点（如 `ark.cn-beijing.volces.com`） | 443 | 推理 + 向量化 | ✅ |
| 客户 Elasticsearch | 9200 / 9243 | 查询 / 审计 / 知识库 | ✅ |
| 客户 Kibana | 5601 | “在 Kibana 中打开”深链 | 可选 |

**站点地址（域名或 IP）**：`CADDY_SITE_ADDRESS` 填分析师访问用的域名或 IP。

用**裸 IP**（如 `https://10.250.1.82/v2/`）也能用：浏览器直连 IP 字面量按 RFC 6066
不发 SNI，Caddy 靠全局 `default_sni` 兜底取证书（`CADDY_DEFAULT_SNI` 缺省回退到站点
地址）。deploy.sh 会自动写好；手工编辑 .env 时，`CADDY_SITE_ADDRESS` 若填了多个
空格分隔的地址，须另外把 `CADDY_DEFAULT_SNI` 设为其中一个（`default_sni` 只接受单值）。

**证书**：由 `.env` 的 `CADDY_TLS` 决定，升级换包不会覆盖它：

| `CADDY_TLS` | 效果 |
|---|---|
| `internal`（默认） | Caddy 内置 CA 签发的**自签名证书**，IP 和域名都适用；浏览器首次访问会弹警告，把根证书分发给分析师电脑信任即可（`docker exec rst-ai-copilot-for-elastic-caddy cat /data/caddy/pki/authorities/local/root.crt`） |
| `/etc/caddy/certs/cert.pem /etc/caddy/certs/key.pem` | 客户自己的证书：把 `cert.pem`、`key.pem` 放进安装目录的 `./certs` |
| `you@example.com` | Let's Encrypt 公网证书：需要公网 DNS 域名，且 80/443 能从公网访问 |

改完执行 `docker compose -f docker-compose.prod.yml up -d caddy` 生效。

长期推荐用**内网域名** + `CADDY_SITE_ADDRESS` 配域名：浏览器正常发 SNI，日后换受信
任证书也顺。无内网 DNS 时，给分析师主机加一条 hosts 记录 `<主机IP> copilot.corp.local`。

---

## 4. 获取交付包

一体包 `RST-AI-Copilot-for-Elastic-<版本>.tar.gz` = 镜像（网关、Caddy、PostgreSQL）+ 全部
部署文件（compose、Caddyfile、`.env.example`、`deploy.sh`、`deploy/` 更新脚本、`docs/`）。
所有版本是同一个包。两条取包路径：

**A. 一条命令（有网主机）**：下载最新版、校验 SHA-256、解压到 `/opt/rst-ai-copilot-for-elastic`
并运行 `deploy.sh`：
```bash
curl -fsSL https://github.com/reallysec/RST-AI-Copilot-for-Elastic/releases/latest/download/install.sh | sudo bash
```
离网主机：在有网的机器上加 `--download-only` 只下载校验，再把包拷过去走 §6。

**B. 手动下载** [Releases](https://github.com/reallysec/RST-AI-Copilot-for-Elastic/releases) 里的包和 `.sha256`：
```bash
sha256sum -c RST-AI-Copilot-for-Elastic-<版本>.tar.gz.sha256   # 校验完整性
```

---

## 5. 安装 Docker（目标主机）

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER          # 退出重登生效
docker version && docker compose version
```

---

## 6. 一键部署

用 §4 A 的一条命令时这一步已自动完成。手动时把交付包拷到目标主机，解压到固定目录
（推荐 `/opt/rst-ai-copilot-for-elastic`，和 `install.sh` 一致；以后升级解压到同一目录）后跑 `deploy.sh`：

```bash
sudo mkdir -p /opt/rst-ai-copilot-for-elastic
sudo tar xzf RST-AI-Copilot-for-Elastic-<版本>.tar.gz -C /opt/rst-ai-copilot-for-elastic --strip-components=1
cd /opt/rst-ai-copilot-for-elastic && sudo ./deploy.sh
```

`deploy.sh` **全程不提问**（1.2.26 起；stdin 是 `/dev/null` 也能跑完），提示中英双语：

1. **预检** Docker 24+ / Compose v2 + 生成 `state/machine-id` 和 `state/server_guid`（license 硬件指纹源，**永不重建**；老安装的 server_guid 会从 `gateway_state` 卷迁出，指纹不变）。
2. **自动 `docker load`** 包内镜像 tar。
3. 生成 `.env`（权限 600），只放机器自己能生成的东西：内部密钥、用户库密码、随机 16 位的 `admin` 初始密码（写成 `RST_ADMIN_PASSWORD_HASH`）、本机时区，以及**访问地址**——默认取本机出口 IP、主机名和 `localhost`。
4. `docker compose -f docker-compose.prod.yml up -d` + 等 healthy。
5. 以 root 运行时顺带装上一键升级服务（§11）。
6. 打印访问地址和 `admin` 初始密码；密码同时写进 `initial-admin-password.txt`（权限 600），登录后请在「用户」里改掉，然后删除这个文件。

Elasticsearch / Kibana、大模型和 license **都在网页里配**：登录后到「系统设置 → Elasticsearch 连接」「AI 配置」「产品激活」（§9）。

参数：`--site "<域名或IP> ..."`（或环境变量 `RST_SITE_ADDRESS`）指定访问地址，空格分隔可写多个；已装好的用它改地址。
`--bundled-elk` 新装时连自带 ES + Kibana（PoC；新装是 9.5.3，升级见 §11.1）。`install.sh` 也接受 `--site` 并透传。
重跑 `deploy.sh` 时保留已有 `.env`，直接启动。

**手动备选**（不走交互）：`cp .env.example .env` 填必填项（见 §17，含 `RST_ADMIN_PASSWORD_HASH`）→
`docker load < RST-AI-Copilot-for-Elastic-images-*.tar` → `docker compose -f docker-compose.prod.yml up -d`。

---

## 7. 冒烟验证

```bash
curl -k https://copilot.corp.local/healthz     # → {"status":"ok"}
curl -k -H "X-RST-Admin-Token: <RST_ADMIN_TOKEN>" https://copilot.corp.local/readyz   # 看 es_write / sso
```

- `/healthz` = 进程存活。
- `/readyz` 不带令牌只返回就绪状态。`RST_ADMIN_TOKEN` 在 `.env` 里；用密码登录后在同一浏览器里
  打开 `/readyz` 也能看到各项结果。
- `/readyz` 的 `es_write` **必须 `ok`**;若 `denied` → ES 账号缺 `.rst_copilot_*` 权限（§8）。
- `sso: disabled`（单用户）、`es ping`（未激活/ES 未通）在此阶段可为非就绪,属预期。

---

## 8. 客户 ES 权限（8.x / 9.x 启用安全）

给 `ES_USER`（或签发 `ES_API_KEY` 的账号）一个角色,至少：

- 集群权限 `monitor`：连通检查（`/readyz` 的 `es`）和平台体检要用；缺了它，带令牌的 `/readyz`
  报 `ping returned False`，体检各项为「未知」。
- 客户日志索引（如 `logs-*`）：`read`、`view_index_metadata`。
- 网关自有索引 `.rst_copilot_*`：`create_index`、`read`、`write`、`manage`
  （审计 ILM 数据流 + 每用户状态需要）。这一组目前有 12 个隐藏索引，角色里用通配
  `.rst_copilot_*` 一次覆盖，别逐个列：
  `audit`（审计）、`userstate`（每用户 UI 状态/偏好）、`kb`（知识库向量）、
  `solutions`（NL→DSL 学习库）、`reports`（运营报告）、`analysis`（分析记录）、
  `alerts`（实时告警）、`cursors`（告警拉取游标）、`conversations`（多轮会话，默认
  `RST_CONVERSATION_BACKEND=es`）、`notify_config` / `deliveries`（通知通道与投递
  出站队列）、`assets`（CSV 导入的资产表）。
- 安全基线索引 `baseline-*`（`baseline-rules`、`baseline-runs`、`baseline-results`）
  和 `eol-catalog`：同样给 `create_index`、`read`、`write`、`manage`。它们不带
  `.rst_copilot_` 前缀，上面的通配盖不到；缺了基线页没有规则，执行返回 403。
  基线的数据源 `logs-osquery_manager.result-*` 给 `read`、`view_index_metadata`。
- 若配了 `KIBANA_URL`（「在 Kibana 中打开」）且 Kibana 沿用这个账号：同一角色在
  Kibana 里再给 `default` 空间的 **Discover: Read**。缺了网关查不到数据视图，链接报
  「没有匹配的数据视图」。
- 若设了 `RST_ILM_BOOTSTRAP=true`（审计走 ILM 数据流）：集群权限再加
  `manage_ilm`、`manage_index_templates`。
- 若启用实时告警拉取（`RST_ALERT_INGEST_INDEX=.alerts-security.alerts-default`）：
  对 `.alerts-security.alerts-*` 和 `.internal.alerts-security.alerts-*` 再给
  `read`、`view_index_metadata`。这些是隐藏索引，Kibana 角色页的下拉不会自动补全，
  把模式手敲进去按 Enter 即可；不需要「包含受限索引」开关。

权限不全表现：`/readyz`（带令牌，见 §7）的 `es_write=denied`,网关日志 `es_write_denied`。

HTTPS 的 ES / Kibana：私有 CA 放进 `./certs`，设 `RST_ES_CA_CERT`；Kibana 证书是另一张
CA 签的再设 `RST_KIBANA_CA_CERT`（不设则沿用 `RST_ES_CA_CERT`，并与公共 CA 一起信任）。
用 API key 时设 `ES_API_KEY`（优先于用户名密码，Kibana 调用也沿用它）。
安全建议：设 `RST_INDEX_WHITELIST=logs-*,filebeat-*` 限制可查询索引。

---

## 9. License 激活（绑本机）

**开源版不需要激活**：装好即可用，不限用户数。企业版和试用按下面做。许可在
[console.reallysec.com](https://console.reallysec.com) 购买或申请试用（或找销售）。

以 **admin** 登录 `https://<地址>/v2/` → 侧栏 **产品激活**（`/v2/license`）。只有管理员能激活：

**在线激活**（默认，需出站 `license.reallysec.com:443`）：
1. 「在线激活」页签里粘贴 license key（`ey…` 开头的一段文本）。
2. 点 **激活** → 状态变为「有效」。许可自动绑定本机主机指纹，**不需要先把任何标识发给厂商**。

**离线激活**（企业版功能，气隙主机，全程不联网）：
1. 切到「离线激活」页签，复制 **主机指纹**（64 位十六进制）。
2. 把指纹交给厂商（或在 console 上填写），拿回绑定该指纹的离线 license 文件（`.lic`）。
3. 上传该文件 → **激活**，本地校验后解锁。

两种方式都要先勾选同意《企业版商业许可协议》（页面上可以打开全文）；开源版不用同意任何协议。谁在什么时候
同意了哪一版，记在 state 卷里许可文件旁的 `eula_acceptances.jsonl`，管理员可用
`GET /api/admin/license/acceptances` 导出。

许可被吊销、到期超过 7 天，或在线主机与许可服务器失联超过 3 天时，产品退回开源版：企业版功能锁定，其余照常，
不删除数据。续期后重新激活或恢复联系即可还原。

激活后页面显示版本、到期时间和功能列表；「撤销当前 license」只清除
本机激活记录（不通知许可服务器），之后可重新激活。

> ⚠️ **永不重建 `state/machine-id` / `state/server_guid`** —— 换文件 = 换硬件，license 要重激活。
> 命令行等价（管理员 token）：
> `curl -k -H "X-RST-Admin-Token: <RST_ADMIN_TOKEN>" https://<地址>/api/license/host-fingerprint`，
> 激活 `POST /api/license/activate`，body `{"license_key": "<license key，或 .lic 文件里的 token>", "accepted_terms": "2.0"}`（`accepted_terms` 是你已阅读并同意的协议版本）。

---

## 10. 访问

```
https://copilot.corp.local/v2/
```
用 `admin` + **部署时设定的口令**在 `/v2` 表单登录。没有出厂口令可用：`.env` 里没有
`RST_ADMIN_PASSWORD_HASH` 时，网关拒绝一切经浏览器（Caddy）进来的登录，并在每次启动时告警。
首次访问要接受自签名证书（见 §3）。

### 10.1 忘记 / 更换管理员口令（单账号部署）

在网关主机的安装目录：

```bash
docker exec rst-ai-copilot-for-elastic-gateway python -m backend.session_auth '<新口令>'
# 把输出写进 .env 的 RST_ADMIN_PASSWORD_HASH=，其中每个 $ 写成 $$
docker compose -f docker-compose.prod.yml up -d gateway
```

改口令会让所有已登录会话失效。多账号部署（§12.1）由管理员在「用户」页重置他人口令。

---

## 11. 升级 / 回滚

**换包升级**（离线主机也适用）：新版交付包解压到**同一个安装目录**后重跑 `deploy.sh`，
它保留现有 `.env`，加载新镜像并把 `GATEWAY_IMAGE_TAG` 改成新版本。`.env`、`state/`
和数据卷都保留，指纹不变，不用重新激活。有网主机重跑 §4 A 的一条命令效果相同。
升级前先看说明：解压后执行 `./deploy.sh --notes`，会列出从当前版本到新版本之间每一版的变化，
「升级前请注意」合并在最上面，不做任何改动。直接跑 `deploy.sh` 也会先打印同样的内容。

**更新记录**：「设置 → 在线更新」保留最近三次更新（在线、离线包、命令行都算）的时间、结果和更新内容，
失败的写明原因和当前版本。记录由宿主机脚本以 root 写在 `.rst-update/public/history/`，只读挂进网关；
不是以 root 运行 `deploy.sh` 时写不进去，网关只会记下版本变了，没有操作人。

**从 1.2.20 及更早版本升到 1.2.21 以上**：1.2.21 把交付包、镜像、容器的名字从
`RST-Elastic-AI-Copilot-*` 改成了 `RST-AI-Copilot-for-Elastic-*`，老网关的在线更新找不到新包，
这一次请用换包升级（重跑 §4 A 的一条命令，或把新包解压到原安装目录后跑 `deploy.sh`）。
**沿用原安装目录**（老安装是 `/opt/rst-elastic-ai-copilot`，一条命令会自动沿用）：数据卷名由
目录决定，`state/` 也在里面，换目录会像数据丢了、指纹也会变。之后的版本照常在线更新。

**更新源**：默认只用 GitHub Releases。访问 GitHub 不稳定的主机，在 `.env` 设
`RST_UPDATE_MIRROR_URL=https://updates.reallysec.com/releases/rst-ai-copilot-for-elastic`，就会先查我们在
中国大陆的更新站，GitHub 兜底；两个源都要过同一个内置公钥的签名校验。1.2.25 至 1.2.31 默认使用更新站，
依赖它的主机要在升级前加上这一行。两者都不能访问的内网环境用离线包升级。
设 `RST_UPDATE_CHECK=0` 则完全不联系更新源（程序版本和内容包都不查），只用离线包升级。

**在线更新**分两段（签名 + 健康门控）：

1. **网关侧**（下载暂存）：网关心跳收到新版 → License/更新页触发下载,或
   `POST /api/admin/release/download`。`release_store` 验签 + 每制品 sha256,
   fail-closed 写入 `./release/staging`。
2. **主机侧**（安装）：
   ```bash
   ./deploy/rst-update.sh              # 载暂存镜像 → 切 GATEWAY_IMAGE_TAG → 健康探测
   ./deploy/rst-update.sh --rollback   # 回上一版
   ```
   `/healthz` 连续 3 次 200 才算成功,否则**自动回滚**。license 状态在 `state/` +
   `gateway_state` 卷,不丢。
   脚本在主机上验过签名后，把交付包里的 `docker-compose.prod.yml`、`docker-compose.sso.yml`、
   `Caddyfile`、`Caddyfile.sso` 一并换成新版（被替换的旧文件留作 `*.bak`，回滚时自动放回），
   `.env` 和 `./certs` 不动。自己改过这几个文件的，升级后从 `.bak` 把改动合回去。

**一键升级（1.2.25 起）**：在宿主机以 root 执行一次

```bash
sudo ./deploy/rst-update.sh --install-service
```

会装上 systemd 服务 `rst-ai-copilot-for-elastic-updater`（以 root 运行 `deploy.sh` 时会自动安装）。之后在
「设置 → 在线更新」点「安装」即可：网关只往 `./release/spool/` 放一个请求，宿主机上的服务自己重新验签、
备份自带用户库（`.rst-update/backups/`，保留最近 3 份）、加载镜像、切换、健康检查（要求运行的就是新版本镜像），
失败自动回滚；进度写在 `.rst-update/public/`，以只读方式挂进网关，界面实时显示每一步。
用了叠加 compose 文件（如自带 ELK）的，安装服务时带上同样的 `COMPOSE_FILE` / `COMPOSE_PROFILES`。
卸载：`sudo systemctl disable --now rst-ai-copilot-for-elastic-updater`。不装这个服务时，手动执行
`sudo ./deploy/rst-update.sh` 的方式照旧可用。

### 11.1 自带 ELK 升级（8.x → 9.x）

只针对用了自带 ES + Kibana（`--bundled-elk`）的安装；连客户自己 ELK 的不用管。1.2.4 之前装的自带 ELK 是 8.12.2，
`.env` 里没有 `RST_ELK_VERSION` 或它是 8.x。ES 9 打不开 8.12 写的数据，要先经过 8.19，**不要直接改 `RST_ELK_VERSION`**。

在安装目录执行：

```bash
bash deploy/rst-elk-upgrade.sh
```

脚本依次：停 ES/Kibana，把数据卷冷备份到 `./backup/es_data-<旧版本>-<时间>.tar.gz` → 起 8.19.22，等 ES 健康、
Kibana 迁移完 → 检查 `_migration/deprecations`，有 critical 就停 → 起 9.5.3。每一步失败都会停在原地并说明，
修好后再跑一次会从当前版本接着升。期间 ES 和 Kibana 不可用（实测几分钟，看数据量）；备份要占和数据卷相当的磁盘。

- **离线主机**：先在联网机器上 `docker pull` 并 `docker save` 这四个镜像，拷过去 `docker load`：
  `docker.elastic.co/elasticsearch/elasticsearch:8.19.22`、`docker.elastic.co/kibana/kibana:8.19.22`，
  以及同名的 `9.5.3`。
- **SSO 形态**：脚本会自动找到正在运行的 `docker-compose.sso.yml` 里的 ES；也可以用 `COMPOSE_FILE=docker-compose.sso.yml` 指定。
- **退回旧版本**（8.19 一旦打开过数据，旧版本就读不了了，只能用备份）：

  ```bash
  docker compose -f docker-compose.prod.yml --profile bundled-elk stop kibana elasticsearch
  docker run --rm -u 0 --entrypoint sh -v <数据卷>:/data -v "$PWD/backup":/backup \
    docker.elastic.co/elasticsearch/elasticsearch:8.12.2 \
    -c 'find /data -mindepth 1 -delete && tar xzf /backup/<备份文件> -C /data'
  sed -i 's/^RST_ELK_VERSION=.*/RST_ELK_VERSION=8.12.2/' .env
  docker compose -f docker-compose.prod.yml --profile bundled-elk up -d elasticsearch kibana
  ```

  数据卷名脚本开头会打印（通常是 `<安装目录名>_es_data`，SSO 形态是 `…_sso_es_data`）。
- 升级稳定运行一段时间后删掉 `./backup` 里的备份。

---

## 12. 多用户

用户数不限，开源版和企业版都一样。SSO 只在企业版。

两条路,按客户有没有 IdP 选一条。**不要同时开** —— 开了 SSO 就由 IdP 说了算,
网关自带的密码登录会在启动时被拒绝。

### 12.1 客户没有 IdP：网关自己管账号

账号存在一个**独立 Postgres** 里。不写客户的 Elasticsearch —— 对客户 ES 的
只读承诺不因为要管人就作废。

```bash
# .env
RST_USER_DB_PASSWORD=<32 位随机串>
RST_USER_DB_URL=postgresql://rst:<同上>@userdb:5432/rst_users
```

```bash
docker compose -f docker-compose.prod.yml up -d userdb gateway caddy
```

客户自己有 Postgres 的话,把 `RST_USER_DB_URL` 指过去,别起 `userdb` 服务。

首次启动会建表,并把 `RST_ADMIN_USERNAME` / `RST_ADMIN_PASSWORD_HASH` 这个
账号写成第一个管理员 —— 所以从单账号部署升上来的,原来的口令照旧能进,不
需要另想一套凭据。**没有迁移脚本,也不需要执行任何 SQL。**

之后管理员在 `/api/users` 增删账号、改角色、停用。停用和改角色**立即生效**,
被改的人不用重新登录。

### 12.2 客户有 IdP：SSO（企业版）

**需要企业版许可**（`sso_oidc`）。`deploy.sh` 不配置 SSO：先照常装好，再手工改用
`docker-compose.sso.yml`（Caddy → oauth2-proxy → 网关，OIDC 对接客户的 IdP）。在客户 IdP
注册一个 OIDC client，回调 URI 填 `https://<地址>/oauth2/callback`，`.env` 里设
`OIDC_ISSUER_URL`、`OIDC_CLIENT_ID`、`OIDC_CLIENT_SECRET`、`OAUTH2_PROXY_REDIRECT_URL`、
`OAUTH2_PROXY_COOKIE_SECRET`（`openssl rand -base64 32 | tr '+/' '-_'`）、`OAUTH2_PROXY_COOKIE_SECURE=true`、
`OAUTH2_PROXY_REVERSE_PROXY=true`、`OAUTH2_PROXY_SKIP_OIDC_DISCOVERY=false`，然后 `docker compose -f docker-compose.sso.yml up -d`。之后重跑 `deploy.sh` 看到 `.env` 里有 `OIDC_ISSUER_URL` 会沿用 SSO 的 compose 文件。
账号由 IdP 管，`RST_USER_DB_URL` 不起作用。

**许可证失效时**（到期超过宽限期、被吊销、心跳长期失败），SSO 停用：用户仍要先过 IdP，然后网关
要求本地账号登录，只有 `.env` 里的 `RST_ADMIN_USERNAME` / `RST_ADMIN_PASSWORD_HASH` 能进。管理员用它
登录、重新激活，SSO 随即恢复。首次激活也是这样登录，所以请确认这个口令已设置并有人保管。

compose 里的 `--profile bundled-idp`（Keycloak + OpenLDAP）**只是演示 / 测试夹具**，不是生产
IdP：它只监听 `127.0.0.1`，启动前必须在 `.env` 设 `KEYCLOAK_ADMIN_PASSWORD`。生产不要启用。

### 12.3 三档角色

| 角色 | 能做什么 |
|---|---|
| `admin` 管理员 | 全部,含用户管理、设置、Provider、索引白名单等管理操作 |
| `analyst` 分析员 | 除管理操作外的全部,含查询、执行、调查、归档、保存 |
| `viewer` 只读 | 只读。除登录 / 登出 / 改自己口令外,任何写请求一律 403 |

只读是**按 HTTP 方法**在网关拦的,不是逐个接口挂的开关 —— 所以对每一个写接口
都成立,包括以后新增的。

SSO 部署下角色来自 IdP 组:

```bash
RST_RBAC_ADMIN_GROUPS=soc-admins
RST_RBAC_ANALYST_GROUPS=soc-l1,soc-l2
RST_RBAC_VIEWER_GROUPS=auditors
```

一个人在多个组里,取最高的那一档。一个组都不在 = 不给角色,行为跟启用角色前
一样(能写,不能管)。要真正落实只读,把组写进 `RST_RBAC_VIEWER_GROUPS`。

---

## 13. 备份

纳入备份：
- `.env` 和 `./state/`（machine-id + server_guid —— 指纹的两半，丢了 license 要重激活）
- `gateway_state` 卷（网关状态）
- `caddy_data` 卷（内置 CA 根证书；丢了浏览器要重新信任新证书）
- `userdb_data` 卷（**账号表**,启用 12.1 时;丢了等于所有人退回只剩首管理员）
- 客户 ES 的 `.rst_copilot_*` 索引（随其快照策略）

前三项 `scripts/backup.sh` 一次备齐（在安装目录里运行）。

脚本:`scripts/backup.sh` / `scripts/restore.sh`。详见 [`BACKUP.md`](BACKUP.md)。

---

## 14. 可选模块

- **安全基线巡检**（等保 2.0 / CIS,读 osquery 结果,确定性、气隙可用）：数据源是
  `logs-osquery_manager.result-*`，ES 权限见 §8 的 `baseline-*` / `eol-catalog` 一条。
- **内容包**（提示词 / 模板更新，不用升级镜像）：网关每天和新版本检查一起，从公开仓
  `content` 预发布取 `content-pack.token`，用镜像内置的发版公钥验签，`pack_version`
  比当前新才应用；所有版本都有，离线激活的主机不出网。离线环境在管理后台导入同一个文件。
  不想自动生效：`.env` 里设 `RST_CONTENT_AUTO_APPLY=0`，新包只保存，由管理员用
  `POST /api/admin/content/rollback/<版本>` 启用（已保存的版本见 `GET /api/admin/content/status`）。

---

## 15. 故障排查

| 症状 | 排查 |
|---|---|
| 打不开 `/v2/` | `docker compose -f docker-compose.prod.yml logs caddy gateway`;确认入站 443、`CADDY_SITE_ADDRESS` 是分析师实际访问的域名或 IP |
| 浏览器提示证书不安全 | 默认自签名证书（§3）：信任 Caddy 根证书或换自有证书 |
| 登录提示口令被拒（远程登录） | `.env` 缺 `RST_ADMIN_PASSWORD_HASH`，按 §10.1 设置 |
| HTTPS 握手失败（裸 IP，TLS internal error） | 确认 caddy 传入了 `CADDY_DEFAULT_SNI`（多地址站点须显式设为其一）;`docker restart rst-ai-copilot-for-elastic-caddy` 生效（`admin off`,reload 不可用） |
| `/readyz`（带令牌，见 §7）es_write=denied | ES 账号缺 `.rst_copilot_*` 建/写权限（§8） |
| 激活报“无法连接 license 服务器” | 出站到 `license.reallysec.com:443` 是否放通;气隙走离线激活（§9） |
| 查询报错 / 空 | ES 连通?`RST_INDEX_WHITELIST` 是否漏了目标索引;LLM key/endpoint 是否正确 |
| 更新后异常 | `./deploy/rst-update.sh --rollback` 回滚 |
| license 突然失效 | 是否重建过 `state/machine-id` / `state/server_guid`?（换文件=换硬件） |

---

## 16. 卸载

在安装目录（默认 `/opt/rst-ai-copilot-for-elastic`）操作。先按 §13 备份，除非确定不再需要。

```bash
cd /opt/rst-ai-copilot-for-elastic
# 自带 ES 时加 --profile bundled-elk；SSO 部署把文件换成 docker-compose.sso.yml

# A. 停止并删除容器，保留数据卷（以后在同目录重新 ./deploy.sh 可原样恢复）
docker compose -f docker-compose.prod.yml down

# B. 连数据卷一起删：网关状态、账号表、Caddy 证书、自带 ES 数据全部丢失，不可恢复
docker compose -f docker-compose.prod.yml down -v

# 删除镜像（版本号按 docker image ls 实际所见）
docker image rm rst-ai-copilot-for-elastic-gateway:<版本> caddy:2 postgres:16-alpine
# 自带 ES 时再删 docker.elastic.co/elasticsearch/elasticsearch:<版本> 和 kibana:<版本>

# 删除安装目录（含 .env 和 state/）
cd / && sudo rm -rf /opt/rst-ai-copilot-for-elastic
```

- **客户 Elasticsearch 里的数据不会被删**：网关写的 `.rst_copilot_*`、`baseline-*`、`eol-catalog`
  索引留在客户集群里，不需要时由客户自行删除。
- **License**：卸载不会通知许可服务器。许可本身仍然有效，但许可服务器仍把这台主机
  的指纹记作一个已占用的节点。要在另一台主机上用同一许可：要么在新主机按 §13 恢复
  `state/`（指纹不变，直接沿用），要么联系厂商释放旧节点后在新主机重新激活。
- `down -v` 删的是激活记录（在 `gateway_state` 卷里），指纹在 `state/` 不变：重新部署后再
  粘贴一次 license key 即可。删了 `state/` 则是新指纹 = 新主机，要重新激活且旧节点仍占着。

---

## 17. 附录:`.env` 关键项

```bash
# —— LLM（可选：推荐在「AI 配置」页添加；写在这里也生效）——
LLM_API_KEY=<key>
LLM_BASE_URL=<端点 URL,如 https://ark.cn-beijing.volces.com/api/v3>   # 产品不内置端点
LLM_MODEL=<model 或 endpoint id>

# —— 客户 Elasticsearch（可选：推荐在「系统设置 → Elasticsearch 连接」里配；不填网关照样启动）——
ES_URL=https://es.corp.local:9200
ES_USER=rst_copilot_gateway
ES_PASSWORD=<password>
# HTTPS + 私有 CA:CA 放 ./certs/es-ca.pem,并:
# RST_ES_VERIFY_CERTS=true
# RST_ES_CA_CERT=/certs/es-ca.pem
RST_INDEX_WHITELIST=logs-*,filebeat-*,winlogbeat-*   # 安全:限制可查询索引
# 查询成本上限(可选,不设走默认)。/api/execute 转发用户给的 DSL,这两个
# 数是网关自己的那道防线;ES 的 max_result_window / search.max_buckets 在
# 它们之后再兜一层。
# RST_MAX_QUERY_SIZE=1000     # from+size 上限(默认 1000)
# RST_MAX_AGG_BUCKETS=10000   # 聚合最多能产出的桶数(默认 10000,嵌套相乘)

# —— 审计（安全产品,建议开）——
RST_AUDIT_ENABLED=1
RST_ILM_BOOTSTRAP=1            # 新部署零接触留存

# —— 网关认证（必填,各 32+ 随机串）——
RST_GATEWAY_SHARED_SECRET=<openssl rand -hex 32>
RST_ADMIN_TOKEN=<openssl rand -hex 32>

# —— Caddy 反代（必填）——
CADDY_SITE_ADDRESS=copilot.corp.local   # 域名或 IP 均可
# CADDY_DEFAULT_SNI=                     # 留空回退到站点地址;站点填多个地址时设为其一(裸 IP 访问必需)
# 登录走网关自带 /v2 表单,账号 admin;口令必须用下面的 RST_ADMIN_PASSWORD_HASH 设定
# (不设则浏览器登录一律被拒,见 §10.1;hash 里的 $ 要写成 $$)。
RST_ADMIN_PASSWORD_HASH=<docker exec rst-ai-copilot-for-elastic-gateway python -m backend.session_auth 'PWD'>

# —— 可选 ——
# KIBANA_URL=https://kibana.corp.local:5601
```

> `deploy.sh` 会自动生成密钥、口令哈希、machine-id 和访问地址;手动填时最小集是「网关认证」「Caddy 反代」两段加 `RST_ADMIN_PASSWORD_HASH`,其余都能在网页里配。

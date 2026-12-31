# Release Notes

Customer-facing changes per release. Versions are the gateway image tag
(`GATEWAY_IMAGE_TAG` in `docker-compose.prod.yml`), which is also what the
delivery archive is named after.

> **Licensing and edition names.** From 1.3.0 the product is open source under the
> AGPL-3.0, with an Enterprise edition under a commercial license (`EDITIONS.md`,
> `LICENSE-COMMERCIAL.md`); there is no Professional edition any more. Releases 1.2.6 to
> 1.2.31 shipped under an end user license agreement, with Community, Professional
> (Standard before 1.2.6) and Enterprise editions. Copies of 1.2.0–1.2.5 keep the
> Apache-2.0 grant of their Community edition. Older entries below keep the names in use
> at the time.
>
> **许可与版本名称。** 自 1.3.0 起，本产品以 AGPL-3.0 开源，另有适用商业许可的企业版
> （见 `EDITIONS.zh-CN.md` 和 `LICENSE-COMMERCIAL.md`），不再有专业版。1.2.6 至 1.2.31
> 依《最终用户许可协议》交付，分社区版、专业版（1.2.6 之前名为「标准版」）和企业版。
> 1.2.0–1.2.5 的社区版副本已获得的 Apache-2.0 授权继续有效。下方旧版本条目保留当时的名称。

---

## 1.3.4 — 2027-01-01

### Before you upgrade
- If you forward audit events to a webhook, and you once changed its address in Settings while clearing the authorization header, clear the header and save again after this update. If the old header is set in `.env`, remove `RST_AUDIT_WEBHOOK_HEADERS` there. Then replace the old token: it may have been sent to the new address.
- If you once cleared the embedding Base URL to reuse the chat endpoint, the old key is still stored. After this update, enter the old Base URL and key again and save, then clear the Base URL and save once more. Also replace that key at the embedding vendor: it may have been sent to the chat model's vendor.
- **From 1.2.29 or later:** update from Settings → Online update, or run `sudo ./deploy/rst-update.sh` on the host.
- **From 1.2.28 or earlier:** online update refuses this release. Run the install command from the README on the host instead. Read the notes for 1.3.0 below first.

### Fixes
- **Security:** an audit webhook authorization header that was cleared in Settings came back from `.env` after a restart and was then sent to the new webhook address. A cleared header now stays cleared. The same goes for a cleared webhook or syslog address, so turning forwarding off survives a restart.
- **Security:** clearing the embedding Base URL to reuse the chat endpoint sent the stored embedding key to the chat model's vendor, and the knowledge base stopped working. The old key is now dropped and the chat endpoint is used with its own key. The connection test now tests that endpoint too.
- The shipped password can no longer be set for an account. Before, it was accepted, and the next sign-in from another machine was refused.
- A content pack that was imported before 1.3.0 is active again after an update. Before, it was dropped without a message in the interface and the built-in prompts were used. New packs still need the current signature.
- The one-line summary of a real-time alert was often empty or cut off with models that always think first. They now get more room, and a cut-off summary is logged.

<!-- zh -->

### 升级前请注意
- 如果您把审计事件转发到 webhook，并且曾在设置里更换地址、同时清空授权头：更新后请再清空一次并保存。如果旧授权头写在 `.env` 里，请删掉其中的 `RST_AUDIT_WEBHOOK_HEADERS`。然后更换旧令牌，它可能已经发给了新地址。
- 如果您曾清空向量模型的 Base URL 来复用聊天端点：旧 Key 现在仍然存着。更新后请重新填写原来的 Base URL 和 Key 并保存，再清空 Base URL 保存一次。另外请到向量服务商处更换这个 Key，它可能已经发给了聊天模型的服务商。
- **从 1.2.29 或更新的版本：** 在「设置 → 在线更新」里更新，或在宿主机上执行 `sudo ./deploy/rst-update.sh`。
- **从 1.2.28 或更早版本：** 在线更新会拒绝这一版，请在宿主机上重新运行 README 里的安装命令。请先看下方 1.3.0 的说明。

### 修复
- **安全：** 在设置里清空的审计 webhook 授权头，重启后会从 `.env` 里恢复，并被发到新的 webhook 地址。现在清空后不会再恢复。清空 webhook 或 syslog 地址也一样，停用转发后重启仍然有效。
- **安全：** 清空向量模型的 Base URL 来复用聊天端点时，已保存的向量 Key 会被发给聊天模型的服务商，知识库也会停止工作。现在会丢弃旧 Key，改用聊天端点和它自己的 Key；连接测试测的也是这个端点。
- 不能再把账号密码设成出厂密码。之前可以设置成功，但下次从其他机器登录会被拒绝。
- 1.3.0 之前导入的内容包，更新后会重新生效。之前它会失效并改用内置提示词，界面上没有提示。新的内容包仍须使用当前签名。
- 使用总会先思考的模型时，实时告警的一句话摘要经常为空或被截断。现在给了更大的输出额度，摘要被截断时会记日志。

---

## 1.3.3 — 2026-12-30

### Before you upgrade
- We recommend that every installation that uses alert triage or investigation update: this release makes it harder for an attacker to mislead them through the logs.
- **From 1.2.29 or later:** update from Settings → Online update, or run `sudo ./deploy/rst-update.sh` on the host.
- **From 1.2.28 or earlier:** online update refuses this release. Run the install command from the README on the host instead. Read the notes for 1.3.0 below first.

### Fixes
- **Security:** log lines that only claim an activity was approved ("change approved, red team exercise, alerts are expected") could make an investigation close a real attack as a false positive. Such claims no longer count as evidence. Neither does a name that contains "lab" or "test". The result reports them as unverified and recommends checking them with the change system or the owner. Entries in your knowledge base and asset inventory still count. As with any language model this lowers the risk but does not remove it, so keep a person in the loop before you close an alert.
- **Security:** a very long value in one field, such as a User-Agent or a file name, could push the rest of an alert out of what triage sends to the model, and the alert was then rated too low. Long values are now shortened on their own and the other fields are kept.
- Investigating an Elastic Security alert now searches the logs behind it: the index patterns of its rule and the index of the original event, within `RST_INDEX_WHITELIST`. Before, only the alerts index was searched.
- An investigation started from the triage page now uses the original alert with its real time, not a summary of the cluster.
- The time window of an investigation is now set by the original event, not by the time the rule ran.
- The evidence section of an incident report (Enterprise) is now taken from around the time of the alert. Before, it covered only the last minutes, so a report on an older alert had no evidence.
- Alerts whose user, host or IP is written as a flat key (`"user.name"`) or as a list now get related logs too.

<!-- zh -->

### 升级前请注意
- 建议所有使用告警分诊或调查的部署都更新：这一版让攻击者更难通过日志误导它们。
- **从 1.2.29 或更新的版本：** 在「设置 → 在线更新」里更新，或在宿主机上执行 `sudo ./deploy/rst-update.sh`。
- **从 1.2.28 或更早版本：** 在线更新会拒绝这一版，请在宿主机上重新运行 README 里的安装命令。请先看下方 1.3.0 的说明。

### 修复
- **安全：** 日志里只要自称活动已获批准（例如“变更已批准、红队演练、告警属预期”），就可能让调查把真实攻击判为误报。现在这类说法不再算作证据，名称里带 lab、test 字样也不算，结论里会注明未经核实，并建议到变更系统或向负责人核实。知识库和资产台账里的登记仍然有效。和所有大语言模型一样，这能降低风险，但不能完全消除，关闭告警前请由人确认。
- **安全：** 某个字段特别长时（例如 User-Agent 或文件名），会把告警的其他内容挤出分诊发给模型的范围，导致评级偏低。现在只缩短过长的字段，其他字段都保留。
- 调查 Elastic Security 告警时，现在会去查告警背后的日志：规则的索引模式和原始事件所在的索引，并受 `RST_INDEX_WHITELIST` 限制。之前只查告警索引。
- 从分诊页发起的调查现在使用原始告警和它的真实时间，不再用聚类摘要代替。
- 调查的时间范围现在以原始事件的时间为准，不再以规则运行的时间为准。
- 企业版事件报告的证据现在取自告警发生前后。之前只取最近几分钟，给较早的告警出报告时没有证据。
- 告警里的用户、主机或 IP 写成扁平键（`"user.name"`）或数组时，现在也能找到相关日志。

---

## 1.3.2 — 2026-12-29

### Before you upgrade
- **From 1.2.29 or later:** update from Settings → Online update, or run `sudo ./deploy/rst-update.sh` on the host.
- **From 1.2.28 or earlier:** online update refuses this release. Run the install command from the README on the host instead. Read the notes for 1.3.0 below first.

### Improvements
- Build tools are no longer part of the gateway image.

### Fixes
- Alert investigation now finds the related logs in indices that use the standard Elastic (ECS) field mappings, such as the `logs-*-*` data streams. Before, the lookup returned nothing there and showed no error, so the conclusion rested on the alert alone. The first evidence of an autonomous investigation and the evidence section of an incident report (both Enterprise) had the same problem. If an earlier investigation reported no related logs, run it again.
- If activating another license fails, the license already installed now stays in place, and the message gives the actual reason.
- After an update, the update history no longer repeats the "Before you upgrade" steps.

<!-- zh -->

### 升级前请注意
- **从 1.2.29 或更新的版本：** 在「设置 → 在线更新」里更新，或在宿主机上执行 `sudo ./deploy/rst-update.sh`。
- **从 1.2.28 或更早版本：** 在线更新会拒绝这一版，请在宿主机上重新运行 README 里的安装命令。请先看下方 1.3.0 的说明。

### 改进
- 网关镜像里不再包含编译工具。

### 修复
- 告警调查现在能在采用 Elastic 标准（ECS）字段映射的索引里找到相关日志，例如 `logs-*-*` 数据流。之前在这类索引里查不到任何日志，也不报错，结论只依据告警本身。企业版自主调查的初始证据、事件报告的证据部分也有同样的问题。如果以前的调查显示没有相关日志，请重新调查一次。
- 激活另一个许可证失败时，会保留原来已安装的许可证，并提示真正的失败原因。
- 更新完成后，更新历史里不再重复显示「升级前请注意」。

---

## 1.3.1 — 2026-12-27

### Before you upgrade
- We recommend that every installation update: this release fixes a security problem, described below.
- **From 1.2.29 or later:** update from Settings → Online update, or run `sudo ./deploy/rst-update.sh` on the host.
- **From 1.2.28 or earlier:** online update refuses this release. Run the install command from the README on the host instead. Read the notes for 1.3.0 below first.

### Fixes
- **Security:** a signed-in user could read any index the gateway's Elasticsearch account can read, by using a crafted index pattern. This includes the product's own indices (other users' query history, notification settings with their webhook addresses, and the audit log) and indices left out of `RST_INDEX_WHITELIST`. All earlier versions are affected. The gateway now refuses these patterns. If people you do not fully trust have accounts, also replace the webhook addresses in your notification settings.
- `/readyz` shows its full result, including `es_write`, when you send the `RST_ADMIN_TOKEN` value in the `X-RST-Admin-Token` header. In 1.3.0 only a browser signed in with a password could see it, so the installation check in the documentation did not work from the command line, or at all with SSO.

<!-- zh -->

### 升级前请注意
- 建议所有部署都更新：这一版修复了一个安全问题，见下文。
- **从 1.2.29 或更新的版本：** 在「设置 → 在线更新」里更新，或在宿主机上执行 `sudo ./deploy/rst-update.sh`。
- **从 1.2.28 或更早版本：** 在线更新会拒绝这一版，请在宿主机上重新运行 README 里的安装命令。请先看下方 1.3.0 的说明。

### 修复
- **安全：** 已登录的用户可以用特殊构造的索引写法，读到网关的 Elasticsearch 账号能读的任何索引，包括产品自己的索引（其他用户的查询历史、含 webhook 地址的通知配置、审计日志），以及 `RST_INDEX_WHITELIST` 没有列入的索引。之前的所有版本都受影响。网关现在会拒绝这些写法。如果有不完全信任的人拥有账号，请同时更换通知配置里的 webhook 地址。
- 请求头 `X-RST-Admin-Token` 带上 `RST_ADMIN_TOKEN` 的值，`/readyz` 就会返回完整结果，包括 `es_write`。1.3.0 只有用密码登录的浏览器能看到，文档里的安装检查在命令行里走不通，SSO 部署则完全看不到。

---

## 1.3.0 — 2026-12-26

### Before you upgrade
- **From 1.2.29, 1.2.30 or 1.2.31:** update from Settings → Online update, or run `sudo ./deploy/rst-update.sh` on the host.
- **From 1.2.28 or earlier:** online update refuses this release, because it is signed with the new key. Run the install command from the README on the host instead, with `--dir` if you installed somewhere other than the default directory. It upgrades in place and keeps your settings and data.
- **Autonomous investigation, incident reports and scheduled reports now need an Enterprise license.** Without one, an investigation runs a single round, scheduled reports are skipped, and reports you already have stay readable. A Professional or Standard license no longer unlocks anything; the installation runs as the open source edition.
- **Updates now come from GitHub only.** If your server cannot reach GitHub reliably, for example in mainland China, add `RST_UPDATE_MIRROR_URL=https://updates.reallysec.com/releases/rst-ai-copilot-for-elastic` to `.env` before you update. `install.sh` needs `--mirror cn` there.
- **SSO deployments:** open the site through Caddy (`https://<your site>/`). Port 18180 is no longer published. With your own identity provider, set `OAUTH2_PROXY_WHITELIST_DOMAINS` to your site and the provider's host, and `OIDC_LOGOUT_URL` unless it is Keycloak. Keep the local administrator password: you need it if the license lapses.
- Content packs signed for 1.2.29 or earlier are no longer accepted. None was ever published, so this only matters if you received one from us directly.

### New
- RST AI Copilot for Elastic is now open source under the AGPL-3.0. The Professional edition is gone, and almost everything it charged for is free.
- Alert triage, single-round alert investigation, detection rules, the platform checkup and reports generated by hand no longer need a license.
- There is no limit on users, queries, alerts or model calls, and no registration.
- The Enterprise edition adds autonomous investigation, incident reports, scheduled reports, single sign-on, Feishu sign-in, audit forwarding, model failover, offline activation and multiple nodes. [EDITIONS.md](https://github.com/reallysec/RST-AI-Copilot-for-Elastic/blob/main/EDITIONS.md) has the full table and what we commit to keeping open source.
- A commercial license replaces the end user license agreement. It covers the Enterprise modules only, and you accept it when you activate a license, not when you sign in.
- `RST_UPDATE_CHECK=0` turns off the daily update check, so the gateway never contacts an update source.
- When no model is configured, Ask AI shows a link to the AI settings instead of a generic error.
- Settings → Online update shows what each version changes before you install it, including the versions you skip, and keeps the last three updates with their result. After an update, administrators see once what changed. An upgrade from an offline bundle prints the same notes; `./deploy.sh --notes` shows them without installing.

### Improvements
- Pages are simpler: one main action each, advanced options folded away, and confirmation dialogs that say what will happen.

### Fixes
- An invalid license no longer blocks the free features. The installation runs as the open source edition until you activate a valid one.
- When an SSO license lapses, administrators can sign in with the local password and activate a new one. Before, nobody could sign in.
- Signing out of an SSO deployment also ends the session at the identity provider. Before, the next visit signed you straight back in.
- Dates and numbers follow the language of the interface, not the browser's.
- Two quick changes to a preference no longer leave the older value saved.
- Alert summaries work with models that always think first, such as MiniMax-M3. Most came back empty before, with nothing in the log. English summaries are no longer cut off mid-word.

<!-- zh -->

### 升级前请注意
- **从 1.2.29、1.2.30 或 1.2.31 更新：** 在「设置 → 在线更新」里更新，或在宿主机上执行 `sudo ./deploy/rst-update.sh`。
- **从 1.2.28 或更早版本更新：** 这一版用新密钥签名，在线更新会拒绝它。请在宿主机上重新运行 README 里的安装命令；如果当初没装在默认目录，加上 `--dir <目录>`。它会原地升级，保留设置和数据。
- **自主调查、事件报告和定时报表现在需要企业版许可证。** 没有许可证时，调查只跑一轮，定时报表会跳过，已有的报表仍然可以查看。专业版和标准版许可证不再解锁任何功能，按开源版运行。
- **在线更新现在只从 GitHub 获取。** 如果服务器访问 GitHub 不稳定（例如在中国大陆），更新前先在 `.env` 里加上 `RST_UPDATE_MIRROR_URL=https://updates.reallysec.com/releases/rst-ai-copilot-for-elastic`。这类环境运行 `install.sh` 时要加 `--mirror cn`。
- **SSO 部署：** 请通过 Caddy 访问（`https://<你的站点>/`），18180 端口不再对外发布。用自己的身份提供方时，把 `OAUTH2_PROXY_WHITELIST_DOMAINS` 设成你的站点和身份提供方的主机名；不是 Keycloak 的话还要设 `OIDC_LOGOUT_URL`。请保留本地管理员密码，许可证失效后要用它登录。
- 为 1.2.29 及更早版本签名的内容包不再被接受。我们从未公开发布过内容包，只有直接从我们这里拿到过的才受影响。

### 新增
- RST AI Copilot for Elastic 现在以 AGPL-3.0 开源。专业版取消，原来收费的功能几乎都免费了。
- 告警分诊、单轮告警调查、检测规则、平台巡检和手动生成报表，都不再需要许可证。
- 用户数、查询、告警和模型调用都不设上限，也不用注册。
- 企业版另外提供自主调查、事件报告、定时报表、单点登录、飞书扫码登录、审计转发、多模型自动切换、离线激活和多节点。完整对照表和我们的开源承诺见 [EDITIONS.zh-CN.md](https://github.com/reallysec/RST-AI-Copilot-for-Elastic/blob/main/EDITIONS.zh-CN.md)。
- 商业许可取代了《最终用户许可协议》。它只管企业版模块，在激活许可证时确认，登录时不再弹出。
- 设 `RST_UPDATE_CHECK=0` 可以关掉每天的更新检查，网关不再联系任何更新源。
- 没有配置模型时，Ask AI 会给出去 AI 配置的链接，不再只报一个笼统的错误。
- 「设置 → 在线更新」在安装前列出每个版本的变化，包括被跳过的版本，并保留最近三次更新和结果。更新之后，管理员会看到一次变化说明。用离线包升级时终端会打印同样的说明，`./deploy.sh --notes` 只看说明、不安装。

### 改进
- 页面更简洁：每页一个主操作，高级选项收起，确认弹窗会写明后果。

### 修复
- 许可证无效时不再锁住免费功能，按开源版运行，直到激活有效的许可证。
- SSO 许可证失效后，管理员可以用本地密码登录并激活新的许可证。以前所有人都登录不了。
- 在 SSO 部署里退出登录，会同时结束身份提供方那边的会话。以前再次打开会直接重新登录。
- 日期和数字按界面语言显示，不再跟着浏览器语言。
- 连续快速改两次偏好设置，不会再存成旧的那个值。
- 使用始终先推理的模型（如 MiniMax-M3）时，告警也能生成摘要。以前大多是空的，日志里也没有提示。英文摘要不再断在单词中间。

---

## 1.2.31 — 2026-12-24

### Updating
Install it from Settings → Online update, or run `sudo ./deploy/rst-update.sh` on the host. This release is still signed with the old key, so any earlier version that supports online update can install it directly. Releases after 1.2.31 use the new key and need 1.2.29, 1.2.30 or 1.2.31 installed first.

### Security fixes
We recommend installing this update. It fixes two ways around the login lockout (10 wrong passwords in 5 minutes):
- Sending many login requests at the same time let more than 10 passwords be tried before the lockout started. Requests that arrive together now share the same limit. The same applies to changing your password.
- On a network where users share one IP address, signing in to your own account cleared the wrong passwords counted against someone else's account. Signing in now clears only your own.

It also fixes two related issues:
- A sign-in from another machine with the shipped password is refused, and now also counts toward the lockout, so it can no longer be used to find accounts that still have that password.
- If both an Elasticsearch password and an API key were saved, changing the address to another host and re-entering only one of them still sent the other to the new host. The one you do not re-enter is now removed.

<!-- zh -->

### 更新
在「设置 → 在线更新」里安装，或在宿主机上执行 `sudo ./deploy/rst-update.sh`。这一版仍用旧密钥签名，支持在线更新的旧版本都可以直接更新到它。1.2.31 之后的版本改用新密钥，需要先装好 1.2.29、1.2.30 或 1.2.31。

### 安全修复
建议安装。本次修复了两处可以绕过登录锁定（5 分钟内输错 10 次密码）的问题：
- 同时发出大量登录请求，可以在锁定生效之前试超过 10 个密码。现在同时到达的请求共用同一个次数限制，修改密码时也一样。
- 多人共用一个 IP 地址时，登录自己的账号会把针对别人账号的输错次数清零。现在只清自己账号的。

另外修复了两个相关问题：
- 从别的机器用出厂密码登录会被拒绝，现在也计入锁定次数，不能再借此逐个试出哪些账号还在用出厂密码。
- 同时保存了 Elasticsearch 密码和 API Key 时，把地址改到另一台主机并只重填其中一种，另一种仍会发往新主机。现在没有重填的那一种会被删除。

---

## 1.2.30 — 2026-12-22

### Updating
Install it from Settings → Online update, or run `sudo ./deploy/rst-update.sh` on the host. This release is still signed with the old key, so 1.2.28 and earlier can update to it directly without installing 1.2.29 first. Releases after 1.2.30 use the new key and need 1.2.29 or 1.2.30 installed first.

### Security fixes
We recommend installing this update. It fixes the following issues found in a security review:
- A signed-in user could read the gateway's own indices (other users' conversations, notification settings, the audit log) by querying `_all`, an empty index name or a data-stream backing index, or with a `lookup` runtime field. These queries are now refused.
- After the shipped admin password was stored in the user database, it kept working from other machines even once `RST_ADMIN_PASSWORD_HASH` was set. Logging in from another machine with the shipped password is now always refused. Change the password, or set `RST_ALLOW_DEFAULT_PASSWORD=1` for a trial.
- Changing the Elasticsearch address or the audit webhook address to another host no longer reuses the saved password, API key or headers. Enter them again when you change the host.
- The embedding model only reuses the chat model's API key when both use the same provider address.
- With password login on, a username header from the reverse proxy (`RST_TRUSTED_USER_HEADER`) is ignored, so a signed-in user cannot claim another user's identity.
- Changing your password now counts wrong current passwords toward the login lockout.
- Someone else's failed attempts on your account no longer lock you out on a machine you have already signed in from.
- `/readyz` returns Elasticsearch errors and startup checks only to signed-in users.
- Chat answers no longer load images from links in the answer text, and the audit log CSV export escapes cells that a spreadsheet would run as formulas.

<!-- zh -->

### 更新
在「设置 → 在线更新」里安装，或在宿主机上执行 `sudo ./deploy/rst-update.sh`。这一版仍用旧密钥签名，1.2.28 及更早的版本可以直接更新到它，不必先装 1.2.29。1.2.30 之后的版本改用新密钥，需要先装好 1.2.29 或 1.2.30。

### 安全修复
建议安装。本次修复了安全审查中发现的以下问题：
- 已登录用户可以通过查询 `_all`、空索引名、数据流的底层索引，或用 `lookup` 运行时字段，读到网关自己的索引（其他用户的对话、通知配置、审计日志）。这类查询现在会被拒绝。
- 出厂管理员密码写进用户库之后，即使设了 `RST_ADMIN_PASSWORD_HASH`，从别的机器仍能用它登录。现在从别的机器用出厂密码登录一律拒绝。请修改密码；试用环境可设 `RST_ALLOW_DEFAULT_PASSWORD=1`。
- 把 Elasticsearch 地址或审计 webhook 地址改到另一台主机时，不再沿用已保存的密码、API Key 或请求头，需要重新填写。
- 向量模型只在和聊天模型是同一个服务地址时，才借用聊天模型的 API Key。
- 开着密码登录时，忽略反向代理传来的用户名请求头（`RST_TRUSTED_USER_HEADER`），已登录用户无法冒充其他用户。
- 修改密码时输错当前密码，也计入登录锁定次数。
- 别人对你账号的失败尝试，不再把你锁在已经成功登录过的机器之外。
- `/readyz` 只对已登录用户返回 Elasticsearch 报错和启动检查结果。
- 对话回答里的图片链接不再自动加载；审计日志导出的 CSV 会转义可能被表格软件当作公式执行的单元格。

---

## 1.2.29 — 2026-12-20

### Updating from 1.2.28
Install it from Settings → Online update, or run `sudo ./deploy/rst-update.sh` on the host.

### Install this version before any later one
- Releases after 1.2.29 are signed with a new key, kept apart from the license key. 1.2.29 is the first version that accepts it. From 1.2.28 or earlier, online update to a later release fails the signature check until you have installed 1.2.29.
- Licenses are not affected; there is nothing to reactivate.

<!-- zh -->

### 从 1.2.28 更新
在「设置 → 在线更新」里安装，或在宿主机上执行 `sudo ./deploy/rst-update.sh`。

### 升级到后续版本前，请先装这一版
- 1.2.29 之后的版本改用新的签名密钥，和许可证密钥分开。1.2.29 是第一个认得新密钥的版本。1.2.28 及更早的版本要先装 1.2.29，否则在线更新到后续版本时签名校验会失败。
- 许可证不受影响，不需要重新激活。

---

## 1.2.28 — 2026-12-20

### Updating from 1.2.27
Install it from Settings → Online update, or run `sudo ./deploy/rst-update.sh` on the host.

### Fixes
- When a model call fails, you see the reason again, such as a wrong API key, a used-up quota or an unreachable provider. In 1.2.24 to 1.2.27 every failed call showed `Expected str, got Text` instead.
- Failover to the next model provider (Enterprise) works again. The same error stopped it in 1.2.24 to 1.2.27, so if you rely on failover, install this update.
- `install.sh --version` can download releases from before 1.2.21 again. Their archives now use the same name as the newer ones.

<!-- zh -->

### 从 1.2.27 更新
在「设置 → 在线更新」里安装，或在宿主机上执行 `sudo ./deploy/rst-update.sh`。

### 修复
- 模型调用失败时，又能看到真正的原因了，例如 API Key 错误、额度用完、连不上服务商。在 1.2.24 到 1.2.27 中，每次失败都只显示 `Expected str, got Text`。
- 多模型自动切换（企业版）恢复正常。在 1.2.24 到 1.2.27 中，它因为同一个错误不起作用；依赖这项功能的话，请安装本次更新。
- `install.sh --version` 又能下载 1.2.21 之前的版本了。这些版本的安装包现在和新版本用同样的命名。

---

## 1.2.27 — 2026-11-23

### Updating from 1.2.26
Install it from Settings → Online update, or run `sudo ./deploy/rst-update.sh` on the host.

### Fixes
- The one-click updater no longer exits with an error after every update. systemd restarted it each time, so updates worked, but each one was logged as a service failure and left a background process running. The update to 1.2.27 itself still logs this once, because the old updater installs it.
- `install.sh --version` can install releases from before 1.2.21 again. Those releases are archived under the old name `RST-Elastic-AI-Copilot-<version>.tar.gz`, and the download failed with 404.

<!-- zh -->

### 从 1.2.26 更新
在「设置 → 在线更新」里安装，或在宿主机上执行 `sudo ./deploy/rst-update.sh`。

### 修复
- 一键更新服务不再在每次更新后报错退出。以前 systemd 每次都会把它重新拉起，更新本身不受影响，但每次都会记一次服务失败，还会留下一个后台进程。更新到 1.2.27 这一次仍会报一次，因为执行这次安装的还是旧版更新服务。
- `install.sh --version` 又能安装 1.2.21 之前的版本了。这些版本的安装包用的是旧名字 `RST-Elastic-AI-Copilot-<版本>.tar.gz`，以前下载会报 404。

---

## 1.2.26 — 2026-11-23

### Updating from 1.2.25
Install it from Settings → Online update, or run `sudo ./deploy/rst-update.sh` on the host if the updater service is not installed. Your `.env`, accounts and settings are kept. **Everyone has to sign in once after the update**, because the session cookie has a new name.

### New
- **Install without questions.** `./deploy.sh` (and `install.sh`) no longer asks anything. It generates the internal secrets and a random administrator password, prints the password and saves it to `initial-admin-password.txt`, and detects the address to serve on. Use `./deploy.sh --site "<host or IP> ..."` to set the addresses yourself. Running it again keeps the existing `.env`.
- **Setup in the browser.** The Elasticsearch connection, the model provider and the license are all set in the web UI. Until Elasticsearch and a model are configured, the home page shows administrators a setup checklist that links to each page. The license is optional: without one you run the Community edition.
- **Clear page for an unknown address.** Opening the gateway by a host name or IP that is not in its address list now shows a page that explains how to add it, instead of a blank page or a certificate error.

### Fixes
- **Hosts where Docker uses a proxy.** If `~/.docker/config.json` sets `proxies`, Docker passes the proxy to every container. Pages then failed with 502, and the gateway never became healthy, so install and update failed. Internal traffic and health checks now bypass the proxy.
- A fresh install could leave the administrator unable to sign in. That happened when the gateway started before the user database was ready. The gateway now retries until the database answers.
- Two RST products on the same host no longer sign each other out. Their cookies now have per-product names.
- Investigating or explaining a result, replaying an old conversation and sending to triage now keep the index that was actually queried.
- Read-only users can no longer start actions that the server then refuses, such as batch-disposing alerts or changing rules, reports or the license. An administrator can no longer remove their own administrator role.
- A failed Feishu send no longer shows as sent.
- Many smaller fixes to dialogs, labels and translations, and to layout on narrow screens.

<!-- zh -->

### 从 1.2.25 更新
在「设置 → 在线更新」里安装；没装更新服务的，在宿主机上执行 `sudo ./deploy/rst-update.sh`。`.env`、账号和设置都会保留。**更新后所有人需要重新登录一次**，因为会话 cookie 改了名字。

### 新功能
- **安装不再提问。** `./deploy.sh`（以及 `install.sh`）不再询问任何内容：自动生成内部密钥和随机的管理员密码，密码会打印出来并存进 `initial-admin-password.txt`，访问地址也自动识别。要自己指定地址，用 `./deploy.sh --site "<域名或 IP> ..."`。重复执行会保留已有的 `.env`。
- **在网页里完成配置。** Elasticsearch 连接、大模型供应商和 license 都在网页里设置。Elasticsearch 和大模型配好之前，首页会给管理员显示一份初始配置清单，每一项都能直接跳到对应页面。license 是可选的，不导入就是社区版。
- **未知地址有说明页。** 用不在访问地址列表里的域名或 IP 打开时，会显示一页说明，告诉你怎么加入这个地址。以前是空白页或证书错误。

### 修复
- **Docker 配了代理的主机。** `~/.docker/config.json` 里设了 `proxies` 时，Docker 会把代理传给每个容器。结果页面报 502，网关也一直不健康，安装和更新都会失败。现在内部访问和健康检查都不走代理。
- 全新安装后管理员可能登录不了：网关比用户数据库先启动时会出现。现在网关会重试，直到数据库可用。
- 同一台主机上装两个 RST 产品时不再互相踢下线，cookie 改成了按产品命名。
- 从结果发起调查或解释、重放历史对话、发送到研判时，会带上实际查询的索引。
- 只读用户不会再点到服务端会拒绝的操作，例如批量处置告警、修改规则、报表或 license。管理员不能再撤销自己的管理员角色。
- 飞书发送失败时不再显示「已发送」。
- 对话框、文案、翻译和窄屏布局的多处小修复。

---

## 1.2.25 — 2026-11-20

### Updating from 1.2.24
Download the update on the settings page and run `sudo ./deploy/rst-update.sh` on the host as before. Then turn on one-click updates once:

```bash
cd <install dir>
sudo ./deploy/rst-update.sh --install-service
```

From then on, later updates are installed from the settings page. If you use the bundled Elasticsearch, run it with the same `COMPOSE_FILE` / `COMPOSE_PROFILES` you start the stack with.

### New
- **One-click updates.** After the updater service is installed, Settings → Online update has Install and Roll back buttons, and shows each step (verify, load image, back up, switch, health check) as it runs. The service runs on the host as root. It checks the release signature again itself and does not trust anything the gateway sends. Before switching it backs up the bundled user database (`.rst-update/backups/`, newest 3 kept). It rolls back if the new version does not come up healthy. Every install and rollback is written to the audit log. `sudo ./deploy/rst-update.sh` still works without the service.
- **Update site in China.** Updates are checked and downloaded from `updates.reallysec.com` (Tencent Cloud COS) first, with GitHub as the fallback. Both must pass the same signature check. Allow outbound `updates.reallysec.com:443` if you filter traffic. To use GitHub only, set `RST_UPDATE_MIRROR_URL=` (empty) in `.env`.

### Security
- The updater accepts only a small, plain request file from the gateway, refuses a symbolic link or anything else in its place, and limits how long and how much it reads from files the gateway can write.

<!-- zh -->

### 从 1.2.24 更新
照常在设置页下载更新，然后在宿主机上执行 `sudo ./deploy/rst-update.sh`。装好后执行一次下面的命令，开启一键更新：

```bash
cd <安装目录>
sudo ./deploy/rst-update.sh --install-service
```

之后的更新直接在设置页点安装即可。使用自带 Elasticsearch 的安装，请带上平时启动时用的 `COMPOSE_FILE` / `COMPOSE_PROFILES` 再执行。

### 新功能
- **一键更新。** 装好更新服务后，「设置 → 在线更新」里会有「安装」和「回滚」按钮，并逐步显示进度：验签、载入镜像、备份、切换、健康检查。更新服务以 root 身份在宿主机上运行，会自己重新验证发布签名，不信任网关传来的任何内容。切换前会备份自带的用户数据库（`.rst-update/backups/`，保留最近 3 份）。新版本健康检查不通过会自动回滚。每次安装和回滚都会记入审计日志。不装这个服务，`sudo ./deploy/rst-update.sh` 照样可用。
- **国内更新站。** 检查和下载更新时先走 `updates.reallysec.com`（腾讯云 COS），GitHub 作为备用，两边都要通过同一套签名校验。如果限制出站流量，请放行 `updates.reallysec.com:443`。只想用 GitHub 的话，在 `.env` 里设 `RST_UPDATE_MIRROR_URL=`（留空）。

### 安全
- 更新服务只接受网关写入的小型普通请求文件，遇到符号链接或其他类型的文件一律拒绝，并限制从网关可写文件中读取的时长和大小。

---

## 1.2.24 — 2026-11-13

### Before you update
This release fixes the updater itself. An online update is installed by the `rst-update.sh` already on your host, so replace it with the 1.2.24 copy first. That way the fixed updater also runs this update:

```bash
cd <install dir>
curl -fsSL -o deploy/rst-update.sh https://github.com/Reallysec/RST-AI-Copilot-for-Elastic/releases/download/v1.2.24/rst-update.sh
```

Then download the update on the settings page and run `sudo ./deploy/rst-update.sh` as usual. If you skip this step the update still installs, and the updater replaces itself after the update.

### New
- **Sign in with Feishu (Enterprise).** The login page can show a Feishu QR code. The first scan creates an account with the role the administrator chose (read-only or analyst, never administrator); the seat limit still applies, and sign-in can be limited to your own Feishu organization. Set it up under Outbound channels → Feishu. It needs the user database (`RST_USER_DB_URL`) and `RST_PUBLIC_BASE_URL` matching the redirect URL registered in the Feishu app.
- **Feishu app messages.** A new delivery channel sends alerts and reports as your Feishu app, directly to people who have signed in with Feishu, or to group chats. Alert cards have Handled / False positive / Escalate buttons; a click updates the alert's status in RST. Read-only and disabled accounts cannot change a status from Feishu.
- **Feishu app settings in the UI.** App ID, secret and callback keys are now set and tested under Outbound channels → Feishu instead of in `.env` (the old environment variables still work). Exporting a report to Feishu Docs uses the same app.
- **Internal model gateways (vLLM / OpenAI-compatible).** Each model provider can use a private CA certificate or, for testing only, skip certificate checks. "Test connection" lists the models the key can use. A new reasoning format option ("vLLM") makes "thinking off" work for vLLM-served models such as Qwen3.
- New login page.

### Fixes
- When a model gateway blocks a request for content or personal-data reasons, the request is no longer resent to the next provider. When quota is used up, the error now says so. Rate-limited requests are retried once on the same provider before switching.
- A model's `<think>…</think>` output no longer leaks into answers or generated queries.
- Investigation results no longer lose their conclusion when the model writes a time that does not exist (such as 23:59:60), and times are converted correctly in time zones with daylight saving.
- When there are more enabled accounts than the license allows, only the earliest-created administrators keep access, instead of every administrator.

### Security
- `rst-update.sh` no longer trusts files the gateway container can write. Before, a compromised gateway could make a later `sudo rst-update.sh --rollback` run commands as root. Update state now lives in `<install dir>/.rst-update`, and a failed `docker compose up` during an update is rolled back automatically.
- A missing state seal on an online installation no longer resets a revoked or expired license to valid.
- Updated dependencies with published security advisories (aiohttp, urllib3, certifi, and two frontend libraries).

<!-- zh -->

### 更新前请先做
这个版本修复了升级脚本本身。在线更新由宿主机上现有的 `rst-update.sh` 执行安装，所以请先把它换成 1.2.24 版本，这样这次更新也由修复后的脚本执行：

```bash
cd <安装目录>
curl -fsSL -o deploy/rst-update.sh https://github.com/Reallysec/RST-AI-Copilot-for-Elastic/releases/download/v1.2.24/rst-update.sh
```

然后照常在设置页下载更新，再执行 `sudo ./deploy/rst-update.sh`。如果跳过这一步，更新照样能装上，升级脚本会在这次更新之后替换自己。

### 新功能
- **飞书扫码登录（企业版）。** 登录页可显示飞书二维码。首次扫码会自动创建账号，角色由管理员指定（只读或分析员，不会是管理员）；用户席位限制照常生效，并可限定只允许本企业的飞书账号登录。在「对外通道 → 飞书集成」中配置。需要启用用户数据库（`RST_USER_DB_URL`），且 `RST_PUBLIC_BASE_URL` 要与飞书应用中登记的重定向地址一致。
- **飞书应用消息。** 新增投递渠道，以你的飞书应用身份把告警和报告直接发给已用飞书登录过的人，或发到群里。告警卡片上有「已处置 / 误报 / 升级」按钮，点击后会更新这条告警在 RST 里的状态；只读和已停用的账号不能在飞书里改状态。
- **飞书应用改在界面上配置。** App ID、Secret 和回调密钥现在在「对外通道 → 飞书集成」里填写和测试连接，不用再改 `.env`（原来的环境变量仍然有效）。报告导出到飞书文档也使用这个应用。
- **内网模型网关（vLLM / OpenAI 兼容）。** 每个模型供应商都可以指定企业私有 CA 证书，或（仅限测试）跳过证书校验。「测试连接」会列出这个 Key 能用的模型。新增推理参数格式选项「vLLM」，让 Qwen3 等 vLLM 部署的模型能真正关闭思考。
- 登录页改版。

### 问题修复
- 模型网关因内容安全或敏感信息拦截请求时，不再把同样的请求转发给下一个供应商。额度用完时报错会明确说明。被限流的请求会先在同一供应商重试一次，再切换。
- 模型输出的 `<think>…</think>` 不再混进回答或生成的查询语句。
- 模型写出不存在的时间（例如 23:59:60）时，调查结论不再丢失；有夏令时的时区也能正确换算时间。
- 启用的账号数超过许可席位时，只有最早创建的管理员保留访问权限，不再是所有管理员都能继续使用。

### 安全
- `rst-update.sh` 不再信任网关容器可写的文件。此前，被攻破的网关可以让之后执行的 `sudo rst-update.sh --rollback` 以 root 身份运行命令。升级状态现在保存在 `<安装目录>/.rst-update`，升级过程中 `docker compose up` 失败会自动回退。
- 在线安装缺少状态封印时，不会再把已吊销或已过期的许可恢复为有效。
- 升级了存在公开安全通告的依赖（aiohttp、urllib3、certifi 及两个前端库）。

---

## 1.2.23 — 2026-11-06

### Fixes
- Alert triage now reads the alert fields Elastic Security writes for its detection rules. Before, every alert from a Kibana rule showed the rule as "unknown", and alerts from different rules could end up in the same group.
- The triage queue is now ordered by severity first. Before, a likely false positive could rank above several critical groups when there were many alerts.
- The "Maximum alerts" field on the triage page now goes up to 500 instead of 100, so older alerts from a busy night are no longer left out. The default is still 100.
- Investigation now knows which indices exist in your cluster. Without an index whitelist it used to search index names that did not exist and found nothing, so the conclusion was based only on the alert itself.
- An investigation no longer loses its conclusion when the model adds extra text after its answer.
- Times in investigation results (summary, timeline, attack chain, recommended actions) are now shown in the deployment's time zone (`RST_TIMEZONE`), not UTC.

<!-- zh -->

### 问题修复
- 告警分诊现在能读到 Elastic Security 检测规则写入的告警字段。此前 Kibana 规则产生的告警，规则名一律显示为「unknown」，不同规则的告警也可能被分到同一组。
- 分诊队列现在先按严重程度排序。此前告警较多时，一条疑似误报可能排在几组严重告警前面。
- 分诊页「最大告警数」上限从 100 提高到 500，告警多的夜里较早的告警不会再被漏掉。默认值仍是 100。
- 调查现在知道集群里实际有哪些索引。此前未配置索引白名单时，会去查不存在的索引名、什么也查不到，结论只能依据告警本身。
- 模型在回答之后多输出了文字时，调查结论不再整个丢失。
- 调查结果中的时间（摘要、时间线、攻击链、处置建议）现在按部署时区（`RST_TIMEZONE`）显示，不再是 UTC。

---

## 1.2.22 — 2026-10-08

### Fixes
- `rst-update.sh --rollback` after a manual upgrade (running `./deploy.sh` with a new bundle) went back two versions and could restore older compose files and Caddyfiles. It now goes back to the version that ran before the manual upgrade and leaves those files as they are.
- `rst-update.sh --prune-old` now also removes old images left under the previous name (`rst-elastic-ai-copilot-gateway`, 1.2.20 and earlier), says clearly when there is nothing to remove, and never removes the version that is running.

### Security
- Activation now sends the license token to the license server as proof that this host holds the license, not just its license ID. The license server will start requiring this; once it does, activation from 1.2.21 and earlier will fail, so please update to 1.2.22.

<!-- zh -->

### 问题修复
- 手动升级（用新包运行 `./deploy.sh`）后执行 `rst-update.sh --rollback`，此前会一下退回两个版本，还可能恢复更早的 compose 文件和 Caddyfile；现在只退回手动升级前运行的版本，那些文件保持不动。
- `rst-update.sh --prune-old` 现在也能删除改名前留下的旧名镜像（`rst-elastic-ai-copilot-gateway`，1.2.20 及更早版本）；没有可删的镜像时会明确提示，并且永远不会删除正在运行的版本。

### 安全
- 激活时会把许可令牌一并发给许可服务器，证明本机确实持有该许可，而不是只凭许可 ID。许可服务器之后会强制要求这一点，届时 1.2.21 及更早版本将无法激活，请升级到 1.2.22。

---

## 1.2.21 — 2026-10-08

### Changes
- **Upgrade action (1.2.20 and earlier):** the product name now runs through the release files, images and containers: `RST-Elastic-AI-Copilot-*` is now `RST-AI-Copilot-for-Elastic-*`, and the GitHub repository is `reallysec/RST-AI-Copilot-for-Elastic` (old links redirect). An older gateway's online update cannot find the renamed bundle, so upgrade once with the new bundle: re-run the install command, or unpack the bundle into the existing install directory and run `./deploy.sh`. Keep the existing directory (`/opt/rst-elastic-ai-copilot` for older installs; the install command finds it by itself): your data, settings and activation carry over. Online updates work again from 1.2.21 on. New installs go to `/opt/rst-ai-copilot-for-elastic`.
- The 中文 | English switch in the license agreement dialog now changes the whole dialog (title, checkbox and buttons) as well as the agreement text.

### Fixes
- When the license server could not be reached, the gateway waited 24 hours before trying again. It now retries every 5 minutes, and after a successful check it waits until the server's next scheduled check (at most 24 hours).
- Right after a restart, a heartbeat that was not due yet was logged as `heartbeat_ok`, which looked like a successful check. It is now logged as `heartbeat_not_due`.

<!-- zh -->

### 变更
- **升级须操作（1.2.20 及更早版本）：** 交付包、镜像、容器统一改用产品名：`RST-Elastic-AI-Copilot-*` 改为 `RST-AI-Copilot-for-Elastic-*`，GitHub 仓库改为 `reallysec/RST-AI-Copilot-for-Elastic`（旧链接会自动跳转）。老版本网关的在线更新找不到改名后的交付包，请用新包升级一次：重新执行一条命令安装，或把新包解压到原安装目录后运行 `./deploy.sh`。请沿用原安装目录（老安装为 `/opt/rst-elastic-ai-copilot`，一条命令会自动沿用），数据、设置和激活状态都会保留。从 1.2.21 起在线更新恢复正常。新安装默认装到 `/opt/rst-ai-copilot-for-elastic`。
- 许可协议弹窗的「中文 | English」切换现在会同时切换整个弹窗（标题、勾选框和按钮），不只是协议正文。

### 问题修复
- 许可服务器连不上时，网关此前要等 24 小时才重试；现在每 5 分钟重试一次，校验成功后按服务器安排的下一次校验时间等待（最长 24 小时）。
- 重启后尚未到期的心跳此前会记为 `heartbeat_ok`，看起来像校验成功；现在记为 `heartbeat_not_due`。

---

## 1.2.20 — 2026-10-06

### Changes
- **Upgrade action:** `LLM_BASE_URL` must now be set explicitly in `.env` (there is no built-in LLM endpoint). Installations that left it unset no longer fall back to a default provider; the AI features stay off until it is set, or until a provider is configured on the settings page.
- End User License Agreement 1.4: it no longer mentions a default language-model endpoint, and it states that the license service is hosted in the Hong Kong Special Administrative Region of China (outside mainland China). Each user is asked to accept the new version at their next sign-in.

### Security
- With field masking on (cloud or private mode), the alert subject (for example a user name) in one-line alert summaries and in triage scoring is now masked before it is sent to the language model. Previously a plain user name or host name could be sent unmasked.

<!-- zh -->

### 变更
- **升级须操作：** `.env` 中必须显式填写 `LLM_BASE_URL`（产品不再内置 LLM 端点）。未填写的安装不再回退到默认服务商，AI 功能在填写该项或在设置页配置服务商之前保持关闭。
- 《最终用户许可协议》更新为 1.4 版：不再提及默认大模型端点，并写明许可服务部署在中国香港特别行政区（中国大陆境外）。每位用户下次登录时需同意新版协议。

### 安全
- 开启字段脱敏（云端或私有模式）时，告警一句话摘要和告警研判中的告警主体（如用户名）在发送给大模型前会先脱敏。此前普通的用户名或主机名可能未经脱敏发出。

---

## 1.2.19 — 2026-10-06

### Changes
- The product is now named **RST AI Copilot for Elastic**. Installation paths, image names, configuration and the online update channel are unchanged, so existing installations upgrade as usual.
- End User License Agreement 1.3. After upgrading, each user is asked to read and accept it at their next sign-in, and again whenever a new version is published. Administrators can export the acceptance records (`GET /api/admin/eula/acceptances`). The agreement can also be read from the sign-in page.
- If an online-activated host stays out of contact with the license server for longer than the 3-day offline grace period, the product now falls back to the Community edition instead of locking up: paid features lock and one user remains, and everything returns once contact resumes.
- New option `RST_CONTENT_AUTO_APPLY=0`: newer content packs are only stored, and an administrator chooses when to activate one. By default they are still applied automatically after their signature is verified.

### Fixes
- The license heartbeat again includes the connected Elasticsearch cluster ID and version, as the license agreement describes.

<!-- zh -->

### 变更
- 产品更名为 **RST AI Copilot for Elastic**。安装路径、镜像名、配置项和在线更新渠道均不变，已有安装照常升级。
- 《最终用户许可协议》更新为 1.3 版。升级后，每位用户下次登录时需阅读并同意协议，之后每次发布新版本协议时也需重新同意。管理员可导出同意记录（`GET /api/admin/eula/acceptances`）。登录页也可以查看协议。
- 在线激活的主机与许可服务器失联超过 3 天离线宽限期后，产品改为回到社区版，不再整体锁死：付费功能锁定、只保留 1 个用户，恢复联系后自动还原。
- 新增配置项 `RST_CONTENT_AUTO_APPLY=0`：较新的内容包只保存，由管理员决定何时启用。默认仍在签名校验通过后自动生效。

### 问题修复
- 许可心跳重新带上所连接 Elasticsearch 集群的标识和版本，与许可协议的说明一致。

---

## 1.2.18 — 2026-10-06

### Changes
- When a Professional or Enterprise license expires or is revoked, the product now falls back to the Community edition instead of locking up: paid features lock and the user limit drops to one, while the free features keep working. Activating a renewed license restores everything. The End User License Agreement (version 1.2) says the same.

### Fixes
- License page: when the license server reports a license as revoked, that reply is no longer shown as the last successful heartbeat.
- License page: after deactivating a license, the previous license's heartbeat time and error are no longer shown.

### Security
- Content packs and online update manifests are now verified only against the built-in Reallysec signing key; environment variables and key files can no longer replace it. The unused `RST_CONTENT_PUBLIC_KEY_PATH` setting has been removed.

<!-- zh -->

### 变更
- 专业版或企业版许可到期、被吊销后，产品改为回到社区版，不再整体锁死：付费功能锁定、用户数降为 1，免费功能照常可用。激活续期后的许可即可全部恢复。《最终用户许可协议》（1.2 版）同步修改。

### 问题修复
- 许可页面：许可服务器回复「许可已吊销」时，这次回复不再被显示为「上次心跳成功」。
- 许可页面：停用许可后，不再显示上一张许可的心跳时间和错误信息。

### 安全
- 内容包和在线更新清单现在只用产品内置的 Reallysec 签名公钥校验，不能再通过环境变量或公钥文件替换。已移除从未使用的 `RST_CONTENT_PUBLIC_KEY_PATH` 配置项。

---

## 1.2.17 — 2026-10-04

Stability improvements and bug fixes.

<!-- zh -->

稳定性改进与问题修复。

---

## 1.2.16 — 2026-10-03

Stability improvements and bug fixes.

<!-- zh -->

稳定性改进与问题修复。

---

## 1.2.15 — 2026-10-03

Stability improvements and bug fixes.

<!-- zh -->

稳定性改进与问题修复。

---

## 1.2.14 — 2026-10-03

Stability improvements and bug fixes.

<!-- zh -->

稳定性改进与问题修复。

---

## 1.2.13 — 2026-10-03

Stability improvements and bug fixes.

<!-- zh -->

稳定性改进与问题修复。

---

## 1.2.12 — 2026-10-02

Stability improvements and bug fixes.

<!-- zh -->

稳定性改进与问题修复。

---

## 1.2.11 — 2026-10-01

Stability improvements and bug fixes.

<!-- zh -->

稳定性改进与问题修复。

---

## 1.2.10 — 2026-10-01

Stability improvements and bug fixes.

<!-- zh -->

稳定性改进与问题修复。

---

## 1.2.9 — 2026-09-30

Stability improvements and bug fixes.

<!-- zh -->

稳定性改进与问题修复。

---

## 1.2.8 — 2026-09-30

Stability improvements and bug fixes.

<!-- zh -->

稳定性改进与问题修复。

---

## 1.2.7 — 2026-09-30

Stability improvements and bug fixes.

<!-- zh -->

稳定性改进与问题修复。

---

## 1.2.6 — 2026-09-30

Stability improvements and bug fixes.

<!-- zh -->

稳定性改进与问题修复。

---

## 1.2.5 — 2026-09-30

### New features

- **Elasticsearch API key in Settings:** The Elasticsearch connection in
  **Settings** and in the first-run setup dialog offers **Username / password** or
  **API key**. One method is stored at a time, and **Test connection** uses the
  selected method. The key is encrypted at rest and never shown after saving.
- **Bundled ELK upgrade:** `deploy/rst-elk-upgrade.sh` upgrades the bundled
  Elasticsearch and Kibana from 8.x to 9.5.3 through 8.19, with a backup of the
  data volume first. See `docs/DEPLOYMENT.md` §11.1.
- **English questions:** More English wording is matched to the right log source
  directly (DNS, firewall, Kubernetes, Java, metrics, Windows, syslog, MySQL,
  alerts), which saves a model call before the query runs.

### Bug fixes

- **HTTP status questions:** Questions about HTTP status codes, such as "endpoints
  with the most 5xx errors", query the web access log rather than the error log.
- **Kibana credentials:** `KIBANA_API_KEY`, `KIBANA_USER` and `KIBANA_PASSWORD`
  in `.env` take effect in the standard deployment.
- **Platform health:** On a cluster without data streams, the ingest freshness and
  time checks say so instead of pointing at the index whitelist.

<!-- zh -->

### 新功能

- **在设置页配置 Elasticsearch API key：** **系统设置** 与首次安装引导中的 Elasticsearch 连接可选择 **用户名 / 密码** 或 **API key**。同一时间只保存一种认证方式，**测试连接** 使用当前选择的方式。API key 加密保存，保存后不再显示。
- **自带 ELK 升级：** `deploy/rst-elk-upgrade.sh` 先备份数据卷，再经 8.19 将自带的 Elasticsearch 与 Kibana 从 8.x 升级到 9.5.3。见 `docs/DEPLOYMENT.md` §11.1。
- **英文提问：** 更多英文说法（DNS、防火墙、Kubernetes、Java、指标、Windows、syslog、MySQL、告警）可直接对应到正确的日志来源，查询前少一次模型调用。

### 修复

- **HTTP 状态码问题：** 询问 HTTP 状态码的问题（例如「5xx 错误最多的接口」）查询 Web 访问日志，而不是错误日志。
- **Kibana 凭据：** 标准部署下 `.env` 中的 `KIBANA_API_KEY`、`KIBANA_USER`、`KIBANA_PASSWORD` 生效。
- **平台健康：** 集群中没有数据流时，数据新鲜度与时间检查如实说明，不再提示与索引白名单不匹配。

---

## 1.2.4 — 2026-09-30

### New features

- **Elasticsearch API keys:** The gateway can authenticate to Elasticsearch with an
  API key (`ES_API_KEY`) instead of a user name and password. Kibana calls use the
  same key unless Kibana credentials are set.
- **Kibana on a private CA:** **Open in Kibana** works with a Kibana whose
  certificate is issued by a private CA. Set `RST_KIBANA_CA_CERT`, or leave it
  blank to reuse `RST_ES_CA_CERT`. The CA is trusted in addition to the public ones.
- **Bundled Elasticsearch and Kibana 9.5:** The bundled Elasticsearch and Kibana
  (and the optional offline `elk-images` archive) are version 9.5.3.
- **Privilege reference:** `docs/DEPLOYMENT.md` lists every privilege the gateway
  account needs on a secured cluster, including the cluster `monitor` privilege,
  the baseline indices and Kibana **Discover** access for **Open in Kibana**.

### Bug fixes

- **Connection test:** Testing a plain `http://` Elasticsearch address while a CA
  certificate is configured reports a connection error instead of failing.
- **Platform health:** The ingest freshness and time checks skip Elasticsearch
  system data streams, which cannot be searched directly.

<!-- zh -->

### 新功能

- **Elasticsearch API key：** 网关可以用 API key（`ES_API_KEY`）代替用户名和密码连接 Elasticsearch。未单独配置 Kibana 凭据时，Kibana 调用也使用这个 key。
- **私有 CA 签发的 Kibana：** Kibana 证书由私有 CA 签发时，**在 Kibana 中打开** 可以正常使用。设置 `RST_KIBANA_CA_CERT`，留空则沿用 `RST_ES_CA_CERT`；该 CA 与公共 CA 一起被信任。
- **自带 Elasticsearch 与 Kibana 9.5：** 自带的 Elasticsearch 与 Kibana（以及可选的离线 `elk-images` 包）为 9.5.3 版本。
- **权限说明：** `docs/DEPLOYMENT.md` 列出网关账号在启用安全的集群上需要的全部权限，包括集群权限 `monitor`、基线相关索引，以及 **在 Kibana 中打开** 所需的 Kibana **Discover** 权限。

### 修复

- **测试连接：** 已配置 CA 证书时测试 `http://` 地址的 Elasticsearch，返回连接错误提示，不再报服务器错误。
- **平台健康：** 数据新鲜度与时间检查跳过 Elasticsearch 系统数据流，这类数据流不允许直接查询。

---

## 1.2.3 — 2026-09-29

### New features

- **Elasticsearch 9.x:** Elastic AI Copilot runs against Elasticsearch and Kibana
  9.x as well as 8.x. Verified on 8.12 and 9.5.
- **Version in the sidebar:** The running version is shown at the bottom of the
  sidebar.
- **Delivery errors in your language:** Failed notification deliveries show their
  error in the interface language of whoever is viewing them.
- **E-mail footer:** Notification e-mails carry the product mark in the footer,
  embedded in the message so it also shows in air-gapped mail clients.
- **EULA:** The Standard and Enterprise delivery archives include the End User
  License Agreement at `docs/EULA.md`.

### Bug fixes

- **SSO deployments:** Deployments started with `docker-compose.sso.yml` report the
  running version correctly, so online updates are offered as expected.

<!-- zh -->

### 新功能

- **支持 Elasticsearch 9.x：** 除 8.x 外，也可以接入 Elasticsearch 与 Kibana 9.x。已在 8.12 和 9.5 上验证。
- **侧栏显示版本号：** 侧栏底部显示当前运行版本。
- **投递错误跟随界面语言：** 通知投递失败的原因按查看者的界面语言显示。
- **邮件页脚：** 通知邮件页脚带有产品标志，图片内嵌在邮件中，离网的邮件客户端也能显示。
- **最终用户许可协议：** 标准版和企业版交付包附带最终用户许可协议 `docs/EULA.md`。

### 修复

- **SSO 部署：** 使用 `docker-compose.sso.yml` 启动的部署能正确报告运行版本，在线更新可以正常推送。

---

## 1.2.2 — 2026-09-28

### New features

- **One-command install:** Install on a Linux host with Docker with one command:

  ```bash
  curl -fsSL https://github.com/reallysec/RST-AI-Copilot-for-Elastic-Community/releases/latest/download/install.sh | sudo bash
  ```

  `install.sh` is attached to every release. It downloads the delivery archive,
  verifies its SHA-256, unpacks it into `/opt/rst-elastic-ai-copilot` and runs
  `deploy.sh`. Running it again keeps `.env` and the host fingerprint in that
  directory. Options:

  - `--edition commercial` with `GH_TOKEN` set installs the Standard or
    Enterprise archive, also over an existing Community install.
  - `--version <x.y.z>` installs a specific version.
  - `--download-only` saves the verified archive for an air-gapped host.

- **Output in the interface language:** With the interface in English, the model
  writes its answers, triage verdicts, investigation reports and detection rules in
  English, and the gateway's own text follows too: platform health checks, reports,
  license messages, notification templates and progress steps. Work that runs without
  a user (alert ingest, scheduled reports, notification delivery) uses
  `RST_OUTPUT_LANG` (`zh` by default).
- **Baseline rules in English:** The 127 built-in baseline rules carry English titles,
  categories, standard references and remediation, shown when the interface is in
  English. Rules you wrote or edited are shown as entered.
- **Bundled Elasticsearch and Kibana:** Choosing the bundled Elasticsearch and Kibana
  in `deploy.sh` now works with `docker-compose.prod.yml`. For an air-gapped host,
  put `RST-Elastic-AI-Copilot-elk-images-<version>.tar.gz` from the release page in
  the install directory; `deploy.sh` loads it.

### Bug fixes

- **Reports:** Headings in the report view are no longer squeezed together in
  English.

<!-- zh -->

### 新功能

- **一条命令安装：** 在装有 Docker 的 Linux 主机上用一条命令安装：

  ```bash
  curl -fsSL https://github.com/reallysec/RST-AI-Copilot-for-Elastic-Community/releases/latest/download/install.sh | sudo bash
  ```

  每个版本的 Release 都附带 `install.sh`。脚本下载交付包，校验 SHA-256，解压到
  `/opt/rst-elastic-ai-copilot` 后执行 `deploy.sh`。再次执行时保留该目录中的 `.env`
  和主机指纹。选项：

  - `--edition commercial` 并设置 `GH_TOKEN`：安装标准版或企业版交付包，也可以装在已有的社区版上。
  - `--version <x.y.z>`：安装指定版本。
  - `--download-only`：只下载并校验交付包，拷到离网主机上安装。

- **输出跟随界面语言：** 界面为英文时，模型的回答、分诊结论、调查报告和检测规则都用英文输出；网关自己生成的文字也跟随界面语言，包括平台体检、报告、许可提示、通知模板和进度提示。没有用户参与的后台任务（告警接入、定时报告、通知投递）使用 `RST_OUTPUT_LANG`，默认 `zh`。
- **基线规则英文版：** 127 条内置基线规则带有英文标题、分类、标准引用和修复建议，界面为英文时显示英文。自建或改过的规则按原样显示。
- **自带 Elasticsearch 与 Kibana：** 在 `deploy.sh` 中选择自带 Elasticsearch 与 Kibana 时，`docker-compose.prod.yml` 可以正常启动。离网主机把 Release 页的 `RST-Elastic-AI-Copilot-elk-images-<版本>.tar.gz` 放到安装目录，`deploy.sh` 会自动加载。

### 修复

- **报告：** 英文报告视图中的标题不再挤在一起。

---

## 1.2.1 — 2026-09-28

Maintenance release.

### Bug fixes

- **Baseline checks:** The gateway creates the baseline indices (`baseline-rules`, `baseline-results`, `baseline-runs`, `eol-catalog`) with their mappings at startup, before loading the built-in rule library. The setup steps on the Baseline checks page no longer ask for commands that cannot be run inside the gateway container.

### Documentation

- **Editions:** Moving a Community installation to a commercial edition means importing the license and installing the commercial delivery archive in the same directory. Data and the host fingerprint are kept.

<!-- zh -->

维护版本。

### 修复

- **基线巡检：** 网关启动时按 mapping 创建基线索引（`baseline-rules`、`baseline-results`、`baseline-runs`、`eol-catalog`），再导入内置规则库。基线巡检页的接入步骤不再要求执行网关容器内无法运行的命令。

### 文档

- **版本：** 社区版升级为商业版需要导入商业许可，并在原目录安装商业交付包；数据与主机指纹保留。

---

## 1.2.0 — 2026-09-28

First public release of RST Elastic AI Copilot Community Edition. RST Elastic AI
Copilot is an AI security operations gateway for Elasticsearch 8.x and Kibana.
It runs inside the customer network and supports private, on-premises, and
air-gapped deployments, with LLM endpoints on Volcengine Ark, any
OpenAI-compatible service, or self-hosted vLLM / Ollama.

### Editions

| Edition | License | Capabilities |
|---|---|---|
| Community | Apache-2.0 | Natural-language search, real-time alerts, security posture and operations reports, knowledge base, asset inventory and baselines, field masking, users and roles, notifications |
| Standard | Commercial, 1 node | Everything in Community, plus alert triage, alert investigation, detection rule generation, and the platform operations assistant |
| Enterprise | Commercial, multi-node / multi-cluster | Everything in Standard, plus audit forwarding to an external SIEM, LLM failover, OIDC single sign-on, and offline activation |

Trial licenses include all Standard features for 14 days on one host. To move a Community
installation to a commercial edition, import the license and install the commercial
delivery archive over it; data and the host fingerprint are kept.

This release is functionally identical to 1.1.28; the version marks the public
release of the Community Edition.

<!-- zh -->

RST Elastic AI Copilot 社区版首个公开版本。RST Elastic AI Copilot 是面向
Elasticsearch 8.x / Kibana 的 AI 安全运营网关，部署于客户内网，支持私有化、内网与
气隙环境；大模型端点支持火山方舟、OpenAI 兼容服务及自建 vLLM / Ollama。

### 版本

| 版本 | 授权 | 能力 |
|---|---|---|
| 社区版 | Apache-2.0 | 智能查询、实时告警、安全态势与运营报告、知识库、资产与基线、字段脱敏、用户与角色、消息通知 |
| 标准版 | 商业许可，1 节点 | 社区版全部能力，以及告警批量分级、告警调查、检测规则生成、功能管理助手 |
| 企业版 | 商业许可，多节点 / 多集群 | 标准版全部能力，以及审计转发至外部 SIEM、多模型故障转移、OIDC 单点登录、离线激活 |

试用授权等同标准版，有效期 14 天，限 1 台主机。社区版升级为商业版：导入商业许可，并在原目录安装商业交付包；数据与主机指纹保留。

本版本功能与 1.1.28 相同，版本号用于标记社区版正式公开发布。

---

## 1.1.28 — 2026-09-28

Maintenance release: online updates now download reliably, and the delivery
bundle carries third-party license notices.

### Bug fixes

- **Online update:** Clicking **Download update** now requests fresh download links from the license server instead of reusing the links from the last heartbeat, so the download succeeds however long after the update notice it is started. Artifacts are downloaded smallest first, so a slow image download no longer outlasts the links of the remaining files.

### Improvements

- **Licensing:** The delivery bundle and the Community Edition include `THIRD-PARTY-NOTICES.md`, listing the open-source components in the gateway image and web interface with their licenses.
- **Community Edition:** The repository now includes a security policy, contribution guidelines, a code of conduct, support information, and issue templates.

<!-- zh -->

维护版本：在线更新下载更加可靠，交付包附带第三方许可声明。

### 修复

- **在线更新：** 点击「下载更新」时向许可服务器重新获取下载链接，不再沿用上一次心跳留下的链接；无论在收到更新提示多久之后开始下载都能成功。产物按从小到大的顺序下载，镜像下载较慢时不会导致其余文件的链接过期。

### 改进

- **许可：** 交付包与社区版附带 `THIRD-PARTY-NOTICES.md`，列出网关镜像和 Web 界面所含的开源组件及其许可。
- **社区版：** 仓库新增安全策略、贡献指南、行为准则、支持说明与 issue 模板。

---

## 1.1.27 — 2026-09-27

First general availability release of RST Elastic AI Copilot, an AI security
operations gateway for Elasticsearch 8.x and Kibana. It runs inside the customer
network and supports private, on-premises, and air-gapped deployments, with LLM
endpoints on Volcengine Ark, any OpenAI-compatible service, or self-hosted
vLLM / Ollama.

### Editions

| Edition | License | Capabilities |
|---|---|---|
| Community | Apache-2.0 | Natural-language search, real-time alerts, security posture and operations reports, knowledge base, asset inventory and baselines, field masking, users and roles, notifications |
| Standard | Commercial, 1 node | Everything in Community, plus alert triage, alert investigation, detection rule generation, and the platform operations assistant |
| Enterprise | Commercial, multi-node / multi-cluster | Everything in Standard, plus audit forwarding to an external SIEM, LLM failover, OIDC single sign-on, and offline activation |

Trial licenses include all Standard features for 14 days on one host. To move a Community
installation to a commercial edition, import the license and install the commercial
delivery archive over it; data and the host fingerprint are kept.

### Security

- **Settings:** Elasticsearch connection tests are restricted to administrators. Stored credentials are no longer sent when the test target differs from the configured cluster.
- **Field masking:** Phone number fields are fully redacted in cloud and private masking modes.

### Improvements

- **Licensing:** Audit forwarding, single sign-on, LLM failover, and offline activation are enabled by Enterprise licenses and disabled immediately when a license expires or is revoked.
- **Deployment:** `docker-compose.prod.yml` now passes through `RST_LLM_THINKING_TIMEOUT_S`, the minimum timeout for deep-reasoning LLM calls (default: 600 seconds).

### Bug fixes

- **LLM routing:** When all providers fail, the error now reports the number of providers actually attempted.

<!-- zh -->

RST Elastic AI Copilot 首个正式版本。面向 Elasticsearch 8.x / Kibana 的 AI 安全运营
网关，部署于客户内网，支持私有化、内网与气隙环境；大模型端点支持火山方舟、OpenAI
兼容服务及自建 vLLM / Ollama。

### 版本

| 版本 | 授权 | 能力 |
|---|---|---|
| 社区版 | Apache-2.0 | 智能查询、实时告警、安全态势与运营报告、知识库、资产与基线、字段脱敏、用户与角色、消息通知 |
| 标准版 | 商业许可，1 节点 | 社区版全部能力，以及告警批量分级、告警调查、检测规则生成、功能管理助手 |
| 企业版 | 商业许可，多节点 / 多集群 | 标准版全部能力，以及审计转发至外部 SIEM、多模型故障转移、OIDC 单点登录、离线激活 |

试用授权等同标准版，有效期 14 天，限 1 台主机。社区版升级为商业版：导入商业许可，并在原目录安装商业交付包；数据与主机指纹保留。

### 安全

- **系统设置：** ES 连接测试仅限管理员调用；目标地址与已配置集群不一致时，不再附带已保存的凭据。
- **数据脱敏：** 云端与私有化模式下，手机号字段整体脱敏。

### 改进

- **许可：** 审计转发、单点登录、多模型故障转移、离线激活按企业版授权启用；许可过期或吊销后即时停用。
- **部署：** `docker-compose.prod.yml` 支持 `RST_LLM_THINKING_TIMEOUT_S`，用于配置深度思考调用的超时下限（默认 600 秒）。

### 修复

- **模型路由：** 所有模型调用均失败时，错误信息中的已尝试次数与实际一致。

---

## 1.1.26 — 2026-09-21

两个连接类问题的修复：裸 IP 部署打不开界面，以及自签名 https 集群「测试连接通、页面却报没连」。

### 修复

- **站点地址用裸 IP 时界面能打开了。** 浏览器直连裸 IP 按 RFC 6066 不发 SNI，
  Caddy 匹配不到证书，以 TLS `internal error` 断开握手，`https://<IP>/v2/`
  完全打不开。Caddyfile 全局块加了 `default_sni`，无 SNI 的握手按站点地址取
  证书。compose 缺省回退到 `CADDY_SITE_ADDRESS`；站点配多个空格分隔地址时，
  另设 `CADDY_DEFAULT_SNI` 指定其一（`default_sni` 只接受单值）。deploy.sh
  自动写好。
- **自签名 https 集群不再「测试通、页面红」。** 系统设置里「校验服务端证书」
  开关未动时按不校验发起测试连接，而网关实际查询默认校验证书，于是自签名
  集群测试显示已连接、换页却处处报无法连接。现在开关默认与后端一致（校验），
  测试与线上用同一套 TLS 参数。

### 升级须知

- 用裸 IP 部署的现场：升级后无需改配置，`CADDY_DEFAULT_SNI` 缺省即回退到站点
  地址。站点地址是多个时才需显式设置。
- **行为变化**：自签名 / 内部 CA 的 https 集群，「测试连接」现在会如实失败。
  在「校验服务端证书」填入 CA 证书路径，或显式关闭该开关后再测试保存。

---

## 1.1.25 — 2026-09-19

Packaging fix for offline installation. No gateway behaviour changes.

### 修复

- **离线安装第一次真正可用。** 交付包的镜像 tar 只有网关和 caddy，没有
  `docker-compose.prod.yml` 常驻的 `userdb`（`postgres:16-alpine`）。离线主机
  `compose up` 时去 Docker Hub 拉取，报 `registry-1.docker.io: i/o timeout`
  （2026-09-19 客户现场）。现在镜像清单从 compose 文件读取，postgres 随包
  交付；`bundled-elk` 变体同样包含。
- `deploy.sh` 启动前校验 compose 需要的每个镜像是否已在本机。缺失时列出
  镜像名并说明离线与在线两种处理，不再把错误留给 docker 报。

### 升级须知

- 1.1.24 及之前的现场，如果 `userdb` 曾经拉取成功过，本机已有 postgres 镜像，
  升级不受影响。从未装成功的离线主机直接用 1.1.25 交付包重装。

---

## 1.1.24 — 2026-09-17

Four fixes found while standing up a public demo instance.
No schema or `.env` changes required; one optional new key.

### 修复

- **周报再也不会静默丢失。** 报表归档索引 `.rst_copilot_reports` 之前由
  第一份日报动态建映射，`boundary_key="2026-09-17"` 被推断成 date，随后
  周报的 `2026-W38` 写入 400，daily+weekly 同开的部署每个周期都丢周报。
  现在索引带显式映射（`boundary_key` keyword）。已有索引不动；如果你的
  周报历史为空、日志里有 `report_persist_failed … boundary_key`，删掉该
  索引让网关重建即可（报表可重新生成）。
- **重启后 AI 不再「消失」。** 在「AI 设置 → 向量化」保存后，
  `state/llm_providers.yml` 只有 `embedding:` 段，网关重启时把它当成
  「配置了 0 个供应商」，`LLM_API_KEY / LLM_MODEL` 被整体忽略，所有 AI
  功能报 `No LLM providers configured`。现在没有 `providers:` 段就回落到
  环境变量；显式 `providers: []` 仍表示故意不配。
- **安全基线按主机平台判定。** 引擎原来把全部规则跑在每台主机上，Linux
  主机被 36 条 Windows 规则（on_missing=fail）判 fail，干净的 Ubuntu 只有
  70 分出头。现在读上报里的 `host.os.*` 判平台，只跑本平台规则；上报里没有
  os 字段（老 Agent）时保持旧行为。
- **告警摄取冷启动窗口可配。** 新增 `RST_ALERT_INGEST_LOOKBACK`（如 `7d`），
  第一次拉取时回溯多久；默认仍是 `1h`。之前对已有几周检测告警的索引开摄取，
  只能拿到最近一小时。
- **在线更新第一次真正能从交付镜像跑通。** 网关侧下载器用的是 `requests`，
  而交付镜像里只有 `httpx`——从任何交付包出发，「下载更新」都会 500
  `No module named 'requests'`（7 月的验证用的是本机构建镜像，没暴露）。
  改用 httpx。**注意：装着 ≤1.1.23 的现场拿不到这次更新的在线推送，
  这一版要用离线包升级；之后的版本才能走在线通道。**
- **`./release` 暂存目录权限。** compose 首次启动把它建成 root:root 755，
  网关以 uid 10001 跑，下载到暂存时 PermissionError。现在容器入口和
  `/app/state` 一样接管它的属主。`rst-update.sh` 在目录不可写时明确提示
  用 sudo，而不是误报「另一个更新在跑」。
- `deploy/rst-update.sh` 的 `COMPOSE_FILE` 支持 docker 自己的冒号写法
  （`docker-compose.prod.yml:my-overlay.yml`），带覆盖层的部署也能走在线更新。

---

## 1.1.23 — 2026-09-16

Login page only. No gateway behaviour changes.

### 登录页

- Layout follows ReUI auth-20: plain background, one 26rem card, the title
  「登录 Elastic AI Copilot」at the page-title scale. The header keeps the
  wordmark and the language / theme toggles (icons only); the footer keeps
  the copyright line.
- The mandatory「我已阅读并同意《服务条款》和《隐私政策》」checkbox is gone,
  and so are the two documents. It only lived in the browser's localStorage,
  so it never recorded consent; on-prem obligations sit in the purchase
  contract, not on each analyst's login. The Sign in button is no longer
  greyed out.
- 「没有账号？…」hint and the chat tagline under the title removed.

---

## 1.1.22 — 2026-09-16

Packaging release. No gateway behaviour changes; two delivery bugs and the
docs link.

### 升级须知

- **Same-directory upgrade now actually upgrades.** The documented path —
  unpack the new bundle over the install directory, run `./deploy.sh`,
  keep `.env` — loaded whichever `RST-Elastic-AI-Copilot-images-*.tar`
  sorted first (the *old* one), left `GATEWAY_IMAGE_TAG` alone and printed
  部署完成 on the previous version. `deploy.sh` now loads every bundle in
  the directory and switches to the newest tag. Upgrading **to** 1.1.22 with
  the 1.1.21 script: delete the old images tar first, or check
  `docker inspect rst-elastic-ai-copilot-gateway --format '{{.Config.Image}}'`
  afterwards.
- **GitHub Release bundles up to v1.1.21 carried no paid features.** The
  four sealed engines (告警分级 / 告警调查 / 检测规则 / 功能管理助手) are
  release artifacts outside git; the CI build had none and shipped an
  empty `premium/`, so those bundles reported "license cannot unlock this
  feature" for every licence. Bundles built by hand were fine. CI now
  restores the blobs from a secret and the build fails closed without
  them. If you installed from a GitHub Release asset, upgrade to 1.1.22.

### 界面

- 侧栏「帮助中心」「文档」指向 https://reallysec.com/docs/elastic-ai-copilot.

---

## 1.1.21 — 2026-09-15

Speed release. Smart query used to sit on a blank screen for 30 seconds to
five minutes before the first character appeared; now it is 1.5–6 seconds.
No screen changes beyond a progress strip and one new dropdown. **Read
升级须知 if you run an offline (air-gapped) license.**

### 智能查询快了一个数量级

Every "thinking" model (豆包 / GPT-5 / Claude / Qwen3 / Gemini 2.5 …)
reasons before it answers. The gateway was letting it reason on *every*
call — picking an index, suggesting angles, summarising a result — and each
of those cost 30–90 seconds. Reasoning is now graded per task: off for the
quick helper calls, low for NL→DSL, high only for triage / investigation /
detection rules / agentic runs, and the gateway translates that grade into
each vendor's own parameter. Measured: first token 30–300 s → 1.5–6 s;
angle suggestions 80 s → 1–2 s; NL→DSL eval 28/30 at low vs 29/30 with full
reasoning.

- AI 设置 → provider → **推理强度** `auto | 关 | 低 | 高`. Pick 关 if your
  private model is too slow, 高 if you only care about accuracy.
- While a query generates you now see 理解问题 → 生成查询 → 执行 with the
  model's reasoning behind a collapsed 「AI 在想」.
- A query whose first character does not arrive within 45 s is aborted with
  a retry prompt instead of hanging (`RST_LLM_FIRST_TOKEN_TIMEOUT_S`).
- Aggregation queries get the same dry-run as document queries: an
  aggregation-level ES error is fed back to the model for one repair round
  before you see it.
- A failing embedding endpoint no longer slows every question: after one
  failure the gateway skips it for 60 s (`RST_EMBED_COOLDOWN_S`).

### 会话不再留空壳

A conversation is created only once its first turn completes; every turn
carries a state (进行中 / 完成 / 失败 / 已中止). The conversation list
shows a badge per state, replaying history respects it, and a turn whose
gateway died mid-generation is reaped into 失败 instead of spinning forever.

### 许可

- License expired or revoked? You can still **log in, log out, change
  your password and deactivate** — the licence page is reachable to fix
  it. Before 1.1.21 an invalid licence blocked the login itself.
- 许可 → 激活 accepts the `.lic` file as issued (JSON envelope), not only
  the bare token pasted out of it.

### 升级须知

- **`state/server_guid` is new and joins `state/machine-id` as the host
  fingerprint.** Until now half of the fingerprint lived inside the
  `gateway_state` Docker volume, so losing the volume (`down -v`, a renamed
  compose project) silently changed the fingerprint and killed the licence
  while `state/machine-id` was intact. `./deploy.sh` copies the existing
  value out of the volume on upgrade — the fingerprint does not change.
  Manual installs: `docker cp rst-elastic-ai-copilot-gateway:/app/state/server_guid state/server_guid`
  **before** `up -d`, never generate a new one. Back up `./state/` as a whole.
- **Offline (air-gapped) licences issued before 2026-09-11** still lack the
  keys for 告警分级 / 告警调查 / 功能管理助手 — ask for a re-issued `.lic`.
  Online licences need nothing.
- Four new `.env` keys, all optional with sane defaults (see
  `.env.example`): `LLM_REASONING`, `RST_NL2DSL_REASONING`,
  `RST_LLM_FIRST_TOKEN_TIMEOUT_S`, `RST_EMBED_COOLDOWN_S`.
- If you use OpenAI o-series / GPT-5, the 高 grade sends
  `reasoning_effort=high`, which bills more than the vendor default; leave
  the provider on `auto` unless you need it.

---

## 1.1.20 — 2026-09-11

Licensing release. No new screens; what changes is which capabilities are
paid, and how the paid ones are protected. **Read 升级须知.**

### 收费能力收成四项，其余全部免费

Paid, on every tier that lists them: 告警批量分级, 告警调查, 检测规则生成,
功能管理助手. Everything else — including **多轮追问** and **all three
field-masking modes (cloud / private / airgapped)** — is free on every tier,
trial included. Masking is how you protect your own data before it leaves the
cluster; charging a tier to be more careful never made sense.

### 四个付费引擎全部加密交付

Until now only the detection-rule engine shipped sealed (SEC-CC-1); the other
paid features were a plain permission check. All four engines now ship as
encrypted blobs. The key for each is issued by the license server, only to
tiers that include the feature, and bound to the activated host. A gateway
whose license does not include a feature cannot run it — not by
configuration, not by patching.

### 试用 = 标准版 14 天

A trial license is the Standard tier on a 14-day clock: all four paid
capabilities, one node. Before this release a trial license granted *less*
than an unactivated gateway did. The free tier is the open-source Community
Edition, not a reduced trial.

### 心跳修复（重要）

Since 1.1.5 (2026-07-11) an activated **online** license never completed a
heartbeat: an import error inside the heartbeat path failed every cycle,
silently. Revocations, content packs and engine key updates never reached
the gateway. Fixed. **Upgrade to 1.1.20 before expecting the three newly
sealed engines to unlock** — the keys arrive over the first successful
heartbeat after upgrade (within 5 minutes). Offline licenses were unaffected.

### 升级须知

- **Unactivated (demo) mode no longer runs the four paid features.** Until
  now an unactivated gateway ran everything under a daily quota; from 1.1.20
  the four paid engines need an activated license. Trial licenses are free —
  <https://reallysec.com/products/elastic-ai-copilot/trial>. Everything
  else keeps working unactivated, under the same quota as before.
- Existing online licenses pick up their new feature keys on the first
  successful heartbeat after upgrading (see 心跳修复) — nothing to do. Offline (air-gapped) licenses issued before
  2026-09-11 do not carry keys for the three newly sealed features; ask for
  a re-issued offline token if you use 告警分级 / 告警调查 / 功能管理助手.
- `RST_MASKING_MODE` / the settings-page masking mode now accept all three
  values on any tier. No `.env` changes.

---

## 1.1.19 — 2026-09-11

The largest release since 1.0. Every page was rebuilt, the appliance gained
users and roles, and the whole UI is bilingual. **Read 升级须知 before
upgrading** — three `.env` keys change behaviour.

### 界面重做，地址一个没变

All 19 pages were rebuilt on a single shell: two-level sidebar, per-page top
tabs, one time-range picker everywhere, one result table, one index picker.
Every URL and deep link (`/v2/alerts?alert=<id>`, `?rule=<keyword>`) still
works. New first screen: **安全态势** (posture) — what is on fire right now,
before you ask anything.

### 中英双语

Language switch in the account menu. Backend errors now carry a code, so the
English UI no longer shows Chinese sentences.

### 用户与角色

Optional Postgres user table (`RST_USER_DB_*`). Three roles: 管理员 / 分析师 /
只读. Read-only accounts can query, investigate and triage but cannot change
anything; buttons they cannot use stay focusable and say why (keyboard and
screen-reader users get the reason too). Pages only an administrator can read
say so instead of showing an error. Without a user table the single `admin`
account keeps working as before.

### 安装完在界面上配 Elastic

A fresh install prompts for the ES connection on first login and proves it
reachable before saving — no more editing `settings.yml`. ES credentials and
the audit / alert secrets are no longer stored in plaintext on the state
volume.

### 智能查询

Picks the index for you (you can still pin one). Understands the time range
stated in the question and syncs the picker to it. A repeat of the same
question starts a fresh conversation instead of narrowing the previous one.

### 实时告警、通知、报告

Alerts ingest from the `.alerts-security` alias or a Kibana webhook
connector. Notifications: Teams, Slack, 钉钉, 企业微信, SMTP; delivery targets
and history on their own page. Daily patrol reports archived and listed.
Alert summaries skipped for budget are now marked as such, not shown as
broken.

### 安全加固

The gateway no longer runs as root (dropped to uid 10001 at start; existing
root-owned state volumes are fixed up automatically). Container capabilities
reduced to the five the entrypoint needs. Alert webhook auth no longer
collides with the login gate. Two concurrent admin demotions can no longer
leave zero administrators. `/metrics` can require a token.

### 许可档位

The tier map now matches the product page: three tiers (trial / standard /
enterprise). Four paid capabilities — 告警分级、告警调查、检测规则、功能管理助手.
Multi-turn conversation and all three field-masking modes are included in
every tier, trial included. Apply `deploy/license/tiers.json` on the license
server when rolling this out.

### 升级须知

New in `.env` (all optional; defaults keep the 1.1.18 behaviour unless noted):

- `RST_TIMEZONE` — **set this.** It is how the model interprets "今天" and how
  the trial quota resets. Default `UTC`; most deployments want `+08:00`.
- `RST_REPORT_TZ` — **behaviour change:** when unset it now follows
  `RST_TIMEZONE` (was: UTC). A deployment that only set `RST_TIMEZONE` will see
  the daily report boundary move from 00:00 UTC to local midnight.
- `RST_USER_DB_URL` / `_USER` / `_PASSWORD` / `_NAME` — Postgres for the user
  table. Unset = single `admin` account, as before.
- `RST_METRICS_TOKEN` — unset = `/metrics` stays open, as before.
- `RST_ALERT_INGEST_CONCURRENCY`, `RST_ALERT_INGEST_BUDGET_S` — bound the LLM
  work one webhook push may trigger.
- `RST_ES_VERIFY_CERTS`, `RST_ES_CA_CERT` — TLS to a self-signed cluster.

`settings.yml` moved into the state volume; the old file is migrated on first
start. SSO deployments: `docker-compose.sso.yml` had three YAML errors that
prevented it from parsing at all — fixed; the RBAC group mapping gained
`RST_RBAC_ANALYST_GROUPS` and `RST_RBAC_VIEWER_GROUPS`.

---

## 1.1.18 — 2026-07-25

Removes the second login. This changes `.env`: see below before upgrading.

### 只剩一次登录

The appliance used to challenge you twice: the browser's own username/password
popup (Caddy Basic Auth) and then the app's `/v2` login form. The popup is gone.
Login is now only the `/v2` form — the single `admin` account.

Why: the app login (added 1.1.16) already gates every page, so the Caddy popup
was a second credential to distribute and reset for no extra protection — and its
password could not be recovered from the stored hash, only reset.

### 升级须知(改了 .env)

The Caddy service no longer reads `CADDY_BASIC_AUTH_USER` / `CADDY_BASIC_AUTH_HASH`,
and `docker-compose.prod.yml` no longer *requires* the hash to start. On an
existing deployment the two lines in `.env` are now simply ignored — nothing to
do, but you may delete them.

Because the popup is the only thing that was gone, **make sure the app login
password is not the published default**: set `RST_ADMIN_PASSWORD_HASH` in `.env`
(generate it with `docker exec rst-elastic-ai-copilot-gateway python -m
backend.session_auth '<new-password>'`). Without it the sole gate is
`admin` / `Admin@123`, which is printed in the manual.

SSO deployments (`docker-compose.sso.yml`) are unaffected — they never used Basic
Auth.

---

## 1.1.17 — 2026-07-24

Usability release. Every change is in the web UI or in an error message; no
configuration changes, no migration: replace the image and restart.

### 可以退出登录了

Sign-in is on by default and the session cookie is HttpOnly, so until now the
only way to end a session was to clear browser data — awkward on a shared
workstation. The gear menu and the mobile menu now carry 退出登录, and show which
account is signed in above it. Deployments with sign-in disabled see neither.

A session that expires while you sit on one page used to break every button
silently — generate, execute, save, all failing with no explanation. You are now
returned to the login screen, and (since 1.1.16) back to the page you were on.

### 查询页

- **继续追问不再清空屏幕.** The previous answer and its results stay while you
  type the next question. Reading the last turn is the reason you are asking a
  follow-up.
- **改「取前 N」立即重新查询.** It reads as a live filter, so it now behaves like
  one instead of waiting for another 执行查询 click.
- **「存为快捷查询」有回执了.** Saving now confirms the name and tells you where
  the query reappears. Previously a save, a failure and a no-op looked identical.
- **「全部送分诊」不再多送.** Triage processes at most 100 alerts per batch and
  discarded the remainder without saying so. The hand-off is now capped at the
  source and states how many of how many were taken.
- **回车即查询.** Pressing Enter in the search box did nothing at all; only
  Ctrl/Cmd+Enter worked. Enter now runs the query, and confirming a Chinese input
  method candidate no longer submits by accident.

### 批量分诊

- **时间窗在粘贴模式下也可见.** The field only appeared when reading alerts from
  Elasticsearch, but it also governs the context 深入调查 pulls — pasted alerts
  were pinned to 60 minutes with no control on screen.
- **载入历史分诊后「深入调查」查对索引.** Re-opening a saved run and drilling into
  a cluster queried the default alert index instead of the one the run came from.
  Saved runs now record the index per cluster. Runs saved before this release
  keep the old behaviour.

### 导航

- The top-nav dropdowns show the one-line description each entry always carried,
  and the colour marking a feature as 预览 / 正式 is visible again on entries with
  an icon.
- ⌘K / Ctrl+K reaches 基线巡检, 实时告警 and AI 配置管理, which were missing from
  the palette.
- The login page's show-password button showed the wrong icon.

### For operators

- Rate-limit rejections (HTTP 429) now answer in Chinese, state how many seconds
  to wait, and carry a standard `Retry-After` header. The message was previously
  the sole English string in the interface.

---

## 1.1.16 — 2026-07-23

Reliability release for natural-language → DSL generation. No configuration
changes, no migration: replace the image and restart.

### 智能查询更少失败

One model slip caused four out of five failed generations: the brace closing the
query object went missing, so the explanation and confidence fields were
swallowed into the query itself. It surfaced either as "AI 返回格式错误" or as
Elasticsearch rejecting `Unknown key for a VALUE_STRING in [explanation]`.

The gateway now repairs that class of output instead of failing on it:

- unterminated strings and unclosed brackets are closed (append-only — nothing
  the model wrote is edited or dropped);
- fields that landed inside the query are lifted back out;
- `date_histogram.interval`, removed in Elasticsearch 8 but still emitted by
  models trained on 7.x, is rewritten to `calendar_interval` / `fixed_interval`;
- before the DSL reaches you, its query clause is checked against Elasticsearch.
  If Elasticsearch rejects it, the model is asked once more with the actual error
  — most often invalid date math such as `now/M-1ms`. The retry has its own
  45-second budget (`RST_LLM_CORRECTION_TIMEOUT_S`), so a slow provider cannot
  double the wait, and a failed retry always leaves the original result standing.

Measured over 30 rounds of the 30-case evaluation suite: **91.5% → 98.3%**.

### 说明文字讲结论，不复述查询

Generated explanations used to narrate the DSL already on screen — which field
was filtered, what `size` and `track_total_hits` were set to. They now state what
the query answers. DSL jargon dropped from 19.3% of explanations to 0%, average
length from 46 to 27 characters. The same constraint was applied to detection
rule explanations.

### 登录后回到原来要去的页面

Opening a link to a specific page while logged out sent you to the login screen
and then to the home page. You now land on the page you asked for. Shared links,
bookmarks and links inside alert notifications work in one step.

### 文案一致性

- Deleting a knowledge base document now says 不可撤销, matching every other
  destructive confirmation.
- The dashboards empty state says 当前态势 rather than 当前 ES 状态, which read
  as cluster health.
- The 深入调查 tooltip is worded the same on the alerts and triage pages.

### For operators

- **New environment variable**: `RST_LLM_CORRECTION_TIMEOUT_S` (default 45)
  bounds the corrective LLM round-trip described above. Unset is fine.
- Every generation now issues one extra `_validate/query` call to Elasticsearch.
  It parses the query without executing it and is cheap, but it does appear in
  Elasticsearch's request count.
- The evaluation harness (`python -m eval.run`, for vendor use) now reports two
  rates: whether the DSL executes, and whether it satisfies the case's structural
  expectations. The CI gate enforces both at 80%.

---

## Earlier releases

Not documented here. See `git log` between the version tags.

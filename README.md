<p align="center">
  <img src="app/frontend/public/product-mark.svg" width="96" height="96" alt="RST AI Copilot for Elastic">
</p>

<h1 align="center">RST AI Copilot for Elastic</h1>

<p align="center">
  <b>Ask your Elastic logs in plain language.</b><br>
  A self-hosted AI copilot for security operations on the Elasticsearch® and Kibana® you already run:<br>
  search, alert triage and investigation, detection rules. Open source, read-only, air-gap ready, your own model.
</p>

<p align="center">
  <a href="https://github.com/reallysec/RST-AI-Copilot-for-Elastic/releases"><img src="https://img.shields.io/github/v/release/reallysec/RST-AI-Copilot-for-Elastic?label=release&color=00BFB3" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-1BA9F5" alt="License: AGPL-3.0"></a>
  <img src="https://img.shields.io/badge/Elasticsearch-8.x_%7C_9.x-005571?logo=elasticsearch&logoColor=white" alt="Elasticsearch 8.x and 9.x">
  <img src="https://img.shields.io/badge/deploy-Docker-2496ED?logo=docker&logoColor=white" alt="Deploy with Docker">
  <a href="https://reallysec.com/en/docs/elastic-ai-copilot"><img src="https://img.shields.io/badge/docs-reallysec.com-343741" alt="Documentation"></a>
</p>

<p align="center">
  <b>English</b> · <a href="README.zh-CN.md">简体中文</a> · <a href="https://reallysec.com/en/docs/elastic-ai-copilot">Docs</a> · <a href="https://github.com/reallysec/RST-AI-Copilot-for-Elastic/releases">Download</a> · <a href="https://github.com/reallysec/RST-AI-Copilot-for-Elastic/issues">Report an issue</a>
</p>

<p align="center">
  <img src=".github/assets/chat-result.en.png" alt="Smart query: question, generated DSL and result table" width="92%">
</p>

## Why RST AI Copilot for Elastic

- **Works with the stack you have.** One Docker gateway next to your existing Elasticsearch and Kibana. No new data store, no agents; it reads your logs and security alerts where they already are.
- **Read-only by design.** Every generated query is validated as read-only before it runs. The gateway writes only its own `.rst_copilot_*` indices, and an index whitelist bounds what the model may query.
- **Your data stays in your network.** Field masking runs before anything reaches the model. Point it at Volcengine Ark, any OpenAI-compatible endpoint, or a local vLLM / Ollama for fully air-gapped operation.
- **Every step is accountable.** Each login, query, model call and settings change is an audit event you can search.

## Quick start

You need a Linux host with Docker Engine 24+ and Compose v2, network access to Elasticsearch 8.x or 9.x, an OpenAI-compatible LLM endpoint, and a hostname or IP address for the analysts ([full requirements](https://reallysec.com/en/docs/elastic-ai-copilot/install/requirements)).

Install with one command:

```bash
curl -fsSL https://github.com/reallysec/RST-AI-Copilot-for-Elastic/releases/latest/download/install.sh | sudo bash
```

The script downloads the latest bundle, checks its SHA-256, unpacks it into `/opt/rst-ai-copilot-for-elastic` and runs `deploy.sh`. No account, registration or activation is needed. On an air-gapped host, run it elsewhere with `--download-only` and carry the bundle over.

Or download the bundle from [Releases](https://github.com/reallysec/RST-AI-Copilot-for-Elastic/releases) yourself:

```bash
sha256sum -c RST-AI-Copilot-for-Elastic-<version>.tar.gz.sha256
tar xzf RST-AI-Copilot-for-Elastic-<version>.tar.gz
cd RST-AI-Copilot-for-Elastic-<version> && ./deploy.sh
```

`deploy.sh` asks nothing: it loads the images, generates the secrets and an `admin` password, starts the stack behind Caddy TLS, and prints the address and the password. Log in at `https://<hostname-or-IP>/v2/`, then set the Elasticsearch connection and the model in the browser.

By default the certificate comes from Caddy's internal CA, so it is self-signed for an IP address and for a domain alike: the browser warns until you trust the root certificate. To use your own certificate or Let's Encrypt, set `CADDY_TLS` in `.env` (see the deployment guide).

Upgrade, rollback, backup, SSO, Elasticsearch permissions and every `.env` key: [installation docs](https://reallysec.com/en/docs/elastic-ai-copilot/install/deploy).

To build the image from this source instead of installing the official bundle:

```bash
docker build --build-arg BACKEND_STAGE=backend-plain -t rst-copilot .
```

## Features

Everything below is open source, with no limit on users, queries, alerts or model calls. You bring your own model.

- **Smart query**: natural language to Elasticsearch DSL, read-only validation, dry run, aggregation and hit tables, multi-turn follow-ups.
- **Empty-result diagnosis**: points out a wrong time window, a blocking clause, a wrong index or an unmatched source.
- **Live alerts**: `.alerts-security` polling or a Kibana webhook, a summary per alert, grouping and dispositions.
- **Alert triage**: clusters alerts by intent and subject, with model-scored severity and false-positive verdicts.
- **Alert investigation**: gathers context around an alert, then gives a timeline, MITRE ATT&CK mapping, affected assets and actions.
- **Detection rules**: KQL, EQL and threshold drafts with ATT&CK mapping, exported as `.ndjson`. You deploy them.
- **Platform checkup**: an AI reading of the Elastic cluster check.
- **Reports**: daily, weekly and monthly operations reports, generated on demand and archived.
- **Posture**: security posture overview and a local audit trail.
- **Accounts**: local users with administrator, analyst and read-only roles.
- **Context for the model**: field dictionary, runbook knowledge base (RAG), asset and identity ledger, CIS / MLPS 2.0 baselines over osquery.
- **Privacy controls**: field masking (cloud / private / air-gapped) and per-task reasoning levels.
- **Notifications**: Feishu, DingTalk, WeCom, Teams, Slack and email.

<table>
  <tr>
    <td><img src=".github/assets/alerts.en.png" alt="Live alerts"></td>
    <td><img src=".github/assets/posture.en.png" alt="Posture"></td>
  </tr>
</table>

<table>
  <tr>
    <td><img src=".github/assets/triage-result-table.en.png" alt="Batch triage queue"></td>
    <td><img src=".github/assets/rules-result.en.png" alt="Generated detection rule"></td>
  </tr>
</table>

## Enterprise edition

For teams that want the AI to do more of the legwork, or that have to fit into an organisation:

| | Open source | Enterprise |
|---|:---:|:---:|
| Everything under [Features](#features) | ✅ | ✅ |
| **Autonomous investigation**: the AI gathers evidence over several rounds | — | ✅ |
| **Incident reports** and **scheduled reports** | — | ✅ |
| **Single sign-on** (OIDC), **audit forwarding** to a SIEM, **failover** between models | — | ✅ |
| **Offline license activation**, several nodes | — | ✅ |
| License | AGPL-3.0 | Commercial, no AGPL obligations |

The official bundle already contains the Enterprise modules, compiled and locked. An administrator unlocks them on the **License** page: no reinstall, no data migration. [Start a 14-day trial](https://console.reallysec.com) · [Compare the editions](EDITIONS.md)

<p align="center">
  <img src=".github/assets/alerts-investigate-1.en.png" alt="Investigation report" width="92%">
</p>

**Our commitment:** we will never move a feature that is open source back into Enterprise, and we will never cap users, queries, alerts or model calls in the open source edition. [Full text](EDITIONS.md#open-source-commitment)

## Architecture and data boundary

<p align="center">
  <img src=".github/assets/arch.en.svg" alt="Architecture" width="92%">
</p>

- Ingress: the analyst browser on 443 only. Egress: the LLM endpoint, your Elasticsearch / Kibana, and a daily check for new releases on GitHub (`RST_UPDATE_CHECK=0` turns it off). Only an online-activated Enterprise license contacts `license.reallysec.com`.
- Read-only on your indices; the index whitelist bounds what the model may query.
- Field masking runs before anything reaches the model; in air-gapped mode nothing leaves the network.
- Every login, query, model call and settings change is an audit event (`.rst_copilot_audit`), which the Enterprise edition can forward to an external SIEM.

## Supported versions

| Component | Supported |
|---|---|
| Elasticsearch / Kibana | 8.x and 9.x, verified on 8.12 and 9.5. 7.x is not supported |
| LLM endpoint | Volcengine Ark, any OpenAI-compatible API, self-hosted vLLM / Ollama |
| Host | Linux with Docker Engine 24+ and Docker Compose v2 |

## Support

- **New versions and security fixes**: choose Watch › Custom on this repository and tick Releases and Security alerts.
- **Questions and bugs**: open an [issue](https://github.com/reallysec/RST-AI-Copilot-for-Elastic/issues).
- **Security vulnerabilities**: do not open a public issue; follow the [security policy](https://github.com/reallysec/RST-AI-Copilot-for-Elastic/security/policy).
- **Contributing**: see the [contributing guide](https://github.com/reallysec/RST-AI-Copilot-for-Elastic/blob/main/CONTRIBUTING.md).

## License

The code in this repository is licensed under the [GNU AGPL-3.0](LICENSE) (AGPL-3.0-only). The Enterprise modules in the official bundle are not open source; they are covered by the [commercial license](LICENSE-COMMERCIAL.md), which also lets paying customers use the core without the AGPL's obligations. Third-party components: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). "RST", "Reallysec", "斯普朗克" and the product logos are [trademarks](https://github.com/reallysec/RST-AI-Copilot-for-Elastic/blob/main/TRADEMARKS.md).

Elastic, Elasticsearch and Kibana are trademarks of Elasticsearch B.V., registered in the U.S. and in other countries. RST AI Copilot for Elastic is an independent product and is not affiliated with, endorsed by, or sponsored by Elasticsearch B.V. or Elastic N.V.; the names identify the platform it works with.

© Anhui Reallysec Information Technology Ltd.

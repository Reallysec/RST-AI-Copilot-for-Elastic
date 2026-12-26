# Deployment guide — RST AI Copilot for Elastic

A concise English version of [`DEPLOYMENT.md`](DEPLOYMENT.md) (Chinese, the
full reference: Elasticsearch privileges, SSO, roles, troubleshooting and every
`.env` key). Backups: [`BACKUP.md`](BACKUP.md). Licences:
[`LICENSE`](../LICENSE) (AGPL-3.0) for the open source core, [`LICENSE-COMMERCIAL.md`](../LICENSE-COMMERCIAL.md)
for the Enterprise features.

## 1. What you are installing

- A Docker stack: the AI gateway, Caddy (HTTPS on 443) and PostgreSQL (user
  accounts). It connects to **your existing Elasticsearch / Kibana 8.x or 9.x**;
  a bundled Elasticsearch + Kibana is available for proofs of concept.
- One bundle for both editions. Without a licence it runs as the free **open source**
  edition, with no limit on users. An **Enterprise** licence adds autonomous
  investigation, incident reports, scheduled reports, SSO, audit forwarding, LLM
  failover and offline activation. A trial is 14 days of every Enterprise feature.

## 2. Requirements

| Item | Requirement |
|---|---|
| OS | x86_64 Linux (Ubuntu 20.04 / 22.04 / 24.04, RHEL / CentOS 8+, Kylin, UOS, ...) |
| Runtime | Docker Engine **24+**, Docker Compose **v2** (`docker compose` plugin), bash 4+ |
| CPU / RAM | 2 vCPU / 4 GB with your own Elasticsearch; 4 vCPU / 8 GB with the bundled Elasticsearch + Kibana |
| Disk | 20 GB+ plus Elasticsearch data if bundled |
| Elasticsearch / Kibana | 8.x and 9.x (verified on 8.12 and 9.5); 7.x is not supported |
| LLM | Volcengine Ark, any OpenAI-compatible API, or a local vLLM / Ollama |
| Address | A domain **or** an IP address for the analysts |

Network: inbound 443 (and optionally 80) from the analysts. Outbound to the LLM
endpoint, your Elasticsearch / Kibana, `license.reallysec.com:443` (licence
activation and heartbeat; not needed for the open source edition or offline activation) and
`github.com` / `release-assets.githubusercontent.com` for online updates.

**TLS:** set by `CADDY_TLS` in `.env` (upgrades keep it):

- `internal` (default): **self-signed** by Caddy's internal CA, for an IP or a
  domain. Browsers warn until you trust the root certificate
  (`docker exec rst-ai-copilot-for-elastic-caddy cat /data/caddy/pki/authorities/local/root.crt`).
- `/etc/caddy/certs/cert.pem /etc/caddy/certs/key.pem`: your own certificate;
  put `cert.pem` and `key.pem` in `./certs` in the install directory.
- `you@example.com`: a public Let's Encrypt certificate; needs a public DNS name
  and ports 80/443 reachable from the internet.

Apply with `docker compose -f docker-compose.prod.yml up -d caddy`.

## 3. Install

On a connected host:

```bash
curl -fsSL https://github.com/reallysec/RST-AI-Copilot-for-Elastic/releases/latest/download/install.sh | sudo bash
```

This downloads the latest bundle, verifies its SHA-256, unpacks it into
`/opt/rst-ai-copilot-for-elastic` and runs `deploy.sh`. For an air-gapped host, run
it elsewhere with `--download-only`, copy the bundle over, then:

```bash
sha256sum -c RST-AI-Copilot-for-Elastic-<version>.tar.gz.sha256
sudo mkdir -p /opt/rst-ai-copilot-for-elastic
sudo tar xzf RST-AI-Copilot-for-Elastic-<version>.tar.gz -C /opt/rst-ai-copilot-for-elastic --strip-components=1
cd /opt/rst-ai-copilot-for-elastic && sudo ./deploy.sh
```

`deploy.sh` **asks nothing** (1.2.26+; it runs with stdin at `/dev/null`). It
checks Docker, creates the host fingerprint files `state/machine-id` and
`state/server_guid`, loads the bundled images, writes `.env` (mode 600) with
generated internal secrets, a random 16-character `admin` password, this host's
UTC offset and the access address (by default this host's outbound IP, hostname
and `localhost`), starts the stack, installs the one-click updater when run as
root, and prints the URL and the admin password. The password is also saved in
`initial-admin-password.txt` (mode 600): change it on the Users page after
logging in, then delete the file.

Elasticsearch / Kibana, the model provider and the licence are set in the
browser: Settings → Elasticsearch connection, AI settings, and License.

Options: `--site "<domain or IP> ..."` (or `RST_SITE_ADDRESS`) sets the access
address, space-separated for several, and changes it on an existing install;
`--bundled-elk` uses the bundled Elasticsearch + Kibana for a new install (PoC).
`install.sh` passes `--site` through. Re-running `deploy.sh` keeps the existing
`.env`. SSO (`docker-compose.sso.yml`) is set up by hand after a normal install.
If its Enterprise license lapses, SSO stops: after the IdP login the gateway asks
for the local account (`RST_ADMIN_USERNAME` / `RST_ADMIN_PASSWORD_HASH`), so an
administrator can activate a new license. The first activation works the same way.

Without `RST_ADMIN_PASSWORD_HASH` in `.env` every browser login is refused. To
reset it by hand:

```bash
docker exec rst-ai-copilot-for-elastic-gateway python -m backend.session_auth '<new password>'
# put the output into RST_ADMIN_PASSWORD_HASH= in .env, writing every $ as $$
docker compose -f docker-compose.prod.yml up -d gateway
```

Never delete or regenerate `state/machine-id` or `state/server_guid`: they are
the host fingerprint, and changing them means re-activating the licence.

## 4. Activate a licence

The open source edition needs no activation. For Enterprise or a trial, get a
licence from [console.reallysec.com](https://console.reallysec.com) or sales,
log in as **admin** at `https://<host>/v2/` and open **License** in the sidebar
(`/v2/license`):

- **Online** (default; needs outbound `license.reallysec.com:443`): paste the
  licence key (text starting with `ey…`) and click **Activate**. It binds to this
  host by itself; you do not send any identifier to us first.
- **Offline** (Enterprise, air-gapped): switch to the **Offline** tab, copy the
  **host fingerprint**, get an offline licence file (`.lic`) bound to it, upload
  it and click **Activate**. Nothing leaves the host.

Either way you first confirm the Commercial License Agreement, which the page links to.
The open source edition has nothing to accept. Who confirmed which version, and when, is
kept in `eula_acceptances.jsonl` next to the licence file on the state volume; an admin
can export it with `GET /api/admin/license/acceptances`. The page then shows the edition,
expiry and features.

If the licence is revoked or more than 7 days past its expiry, or an online host stays out
of contact with the licence server for more than 3 days, the product falls back to the open
source edition: the Enterprise features lock, everything else keeps working and no data is
deleted. Activating a renewed licence, or restoring contact, brings them back.

**Content packs** (prompt / template updates without a new image) are fetched
with the daily update check and applied once their signature verifies. Set
`RST_CONTENT_AUTO_APPLY=0` in `.env` to only store them; an admin then activates
one with `POST /api/admin/content/rollback/<version>` (stored versions:
`GET /api/admin/content/status`).

## 5. Upgrade

- **New bundle** (works offline): unpack the new bundle into the **same**
  directory and run `./deploy.sh` again; it keeps the existing `.env`. It
  loads the new images and moves `GATEWAY_IMAGE_TAG`; `.env`, `state/`, volumes
  and the activation are kept. Re-running the install command does the same.
  To read what changes first, run `./deploy.sh --notes` in the unpacked bundle: it
  lists every version from the installed one to the new one, with everything under
  "Before you upgrade" at the top, and changes nothing. `./deploy.sh` prints it too.
- **Update history**: Settings → Online update keeps the last three updates (online,
  offline bundle or command line) with their time, result and changes; a failed one
  states why and which version still runs. The host script writes the records as root
  to `.rst-update/public/history/`, which the gateway sees read-only. When `deploy.sh`
  runs without root it cannot write there, and the gateway notes only the version change.
- **Update source**: GitHub Releases. Where GitHub can't be reached reliably, set
  `RST_UPDATE_MIRROR_URL=https://updates.reallysec.com/releases/rst-ai-copilot-for-elastic`
  in `.env` to ask our update site in mainland China first, with GitHub as the fallback;
  both must pass the same embedded-key signature check. Versions 1.2.25 to 1.2.31 used
  that site by default, so a host that relies on it needs this line before upgrading.
  Hosts that reach neither upgrade with the bundle. `RST_UPDATE_CHECK=0` turns off every
  request to the update sources (releases and content packs); upgrade with the bundle then.
- **Online update**: when a new release is offered, download it from the
  License / update page (verified signature and checksums), then on the host run
  `./deploy/rst-update.sh` (health-gated, rolls back automatically) or
  `./deploy/rst-update.sh --rollback`. After verifying the signature on the
  host it also replaces `docker-compose.prod.yml`, `docker-compose.sso.yml`,
  `Caddyfile` and `Caddyfile.sso` with the bundle's copies (the old file is
  kept as `*.bak` and restored on rollback); `.env` and `./certs` are never
  touched. Merge your own edits back from the `.bak` if you had any.
- **One-click updates (1.2.25+)**: run once on the host as root
  `sudo ./deploy/rst-update.sh --install-service` (`deploy.sh` installs it
  when run as root). It installs the systemd service
  `rst-ai-copilot-for-elastic-updater`; after that, click Install under
  Settings → Online update. The gateway only drops a request into
  `./release/spool/`; the service re-verifies the release itself, backs up the
  bundled user database (`.rst-update/backups/`, newest 3 kept), loads the image,
  switches, health-checks that the new image is the one running, and rolls back
  on failure. Progress goes to `.rst-update/public/`, mounted read-only into the
  gateway, and the console shows each step. With an overlay compose (bundled
  ELK), install the service with the same `COMPOSE_FILE` / `COMPOSE_PROFILES`.
  Remove it with `sudo systemctl disable --now rst-ai-copilot-for-elastic-updater`;
  the manual `sudo ./deploy/rst-update.sh` keeps working either way.
- **From 1.2.20 or earlier to 1.2.21+**: 1.2.21 renamed the release files,
  images and containers (`RST-Elastic-AI-Copilot-*` → `RST-AI-Copilot-for-Elastic-*`),
  so the online update of an older gateway cannot find the new bundle. Upgrade
  once with a new bundle instead (re-run the install command, or unpack into the
  existing directory and run `./deploy.sh`). Keep the existing directory
  (`/opt/rst-elastic-ai-copilot` for older installs; the install command picks it
  up by itself): it names the data volumes and holds `state/`, so data and the
  activation carry over. Later updates work online again.
- **Bundled Elasticsearch 8.x → 9.x**: `bash deploy/rst-elk-upgrade.sh` (goes
  through 8.19 and backs up the data volume first).

## 6. Backup and restore

```bash
cd /opt/rst-ai-copilot-for-elastic
bash scripts/backup.sh /backup/rst-copilot      # daily from cron; keeps 30 days
bash scripts/restore.sh /backup/rst-copilot/<file>...
docker compose -f docker-compose.prod.yml up -d --force-recreate gateway caddy
```

`backup.sh` saves the gateway state volume, `.env` + `state/machine-id` +
`state/server_guid` (lose them and the licence must be re-activated) and Caddy's
data volume (internal CA). The archives contain secrets: keep them private.
Accounts (PostgreSQL) use `pg_dump`; audit and knowledge-base indices use
Elasticsearch snapshots. Details: [`BACKUP.md`](BACKUP.md).

## 7. Uninstall

```bash
cd /opt/rst-ai-copilot-for-elastic
# add --profile bundled-elk if you use the bundled ES; SSO installs use docker-compose.sso.yml
docker compose -f docker-compose.prod.yml down        # remove containers, keep data volumes
docker compose -f docker-compose.prod.yml down -v     # also delete all volumes: state, accounts, certificates, bundled ES data
docker image rm rst-ai-copilot-for-elastic-gateway:<version> caddy:2 postgres:16-alpine
cd / && sudo rm -rf /opt/rst-ai-copilot-for-elastic      # .env and state/
```

- Data the gateway wrote into **your** Elasticsearch (`.rst_copilot_*`,
  `baseline-*`, `eol-catalog`) is not removed; delete it there if you no longer
  need it.
- Uninstalling does not notify the licence server. The licence stays valid, but
  the server still counts this host's fingerprint as a used node. To move the
  licence, either restore `state/` on the new host (same fingerprint) or ask us
  to release the old node and activate again.

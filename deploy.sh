#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
# deploy.sh — one-command deployment for RST AI Copilot for Elastic
#
# Run on the customer target host from the unpacked delivery bundle (compose
# files + .env.example + RST-AI-Copilot-for-Elastic-images*.tar).
#
# It asks NOTHING and runs with stdin at /dev/null. Everything an operator may
# not have at install time is set afterwards in the web UI:
#   Settings → Elasticsearch connection   ES / Kibana address and credentials
#   AI settings                           model providers (endpoint, key, model)
#   License                               optional, Enterprise only
# The script only does what needs no human input:
#   preflight → load images → generate .env (internal secrets, a random admin
#   password, the access address detected from this host) → start → install
#   the one-click updater (when root) → print the URL and the admin password.
#
# Re-running it (e.g. a newer bundle) keeps the existing .env and its data. An upgrade
# prints the release notes of every version in between first; ./deploy.sh --notes prints
# them and changes nothing.
# An SSO install (docker-compose.sso.yml, OIDC_* in .env) is kept as such on a
# re-run; a new SSO install is set up by hand, see docs/DEPLOYMENT.md.
#
# Target: bash 4+, Linux (Ubuntu / RHEL / CentOS / 麒麟 / 统信), Docker 24+,
# Compose v2. No internet required when images are bundled.

set -uo pipefail

# ───────────────────────────── 颜色 / 输出 ─────────────────────────────
if [ -t 1 ] && command -v tput >/dev/null 2>&1 && tput setaf 1 >/dev/null 2>&1; then
  C_RED=$(tput setaf 1); C_GREEN=$(tput setaf 2); C_YELLOW=$(tput setaf 3)
  C_BLUE=$(tput setaf 4); C_BOLD=$(tput bold);   C_RESET=$(tput sgr0)
else
  C_RED=''; C_GREEN=''; C_YELLOW=''; C_BLUE=''; C_BOLD=''; C_RESET=''
fi

say()    { printf '%s\n' "$*"; }
ok()     { printf '  %s✓%s %s\n' "$C_GREEN" "$C_RESET" "$*"; }
warn()   { printf '  %s!%s %s\n' "$C_YELLOW" "$C_RESET" "$*"; }
err()    { printf '  %s✗%s %s\n' "$C_RED"   "$C_RESET" "$*" >&2; }
fail()   { FAIL_REASON="$*"; err "$*"; exit 1; }
banner() {
  local s='────────────────────────────────────────────────────────'
  printf '\n%s%s%s\n'  "$C_BLUE" "$s" "$C_RESET"
  printf '  %s%s%s\n' "$C_BOLD" "$*" "$C_RESET"
  printf '%s%s%s\n'   "$C_BLUE" "$s" "$C_RESET"
}

# ───────────────────────────── 参数 ─────────────────────────────
usage() {
  cat <<EOF
deploy.sh — 一键部署 RST AI Copilot for Elastic(全程不需要输入) / one-command deployment (asks nothing)

用法 / Usage: ./deploy.sh [--site "<域名或IP> ..."] [--bundled-elk] [--notes] [--help]

  --site         分析师访问用的域名/IP(空格分隔可写多个)。默认自动取本机 IP + 主机名 + localhost。
                 同环境变量 RST_SITE_ADDRESS。已有 .env 时用它改访问地址。
                 Domain(s)/IP(s) analysts open; default: this host's IP, hostname and localhost.
                 Same as env RST_SITE_ADDRESS. With an existing .env it changes the address.
  --bundled-elk  新装时连自带的 Elasticsearch + Kibana(PoC,需要 ES/Kibana 镜像)。
                 New install with the bundled Elasticsearch + Kibana (PoC; needs their images).
  --notes        只看从当前版本到这个包的更新说明,不做任何改动。
                 Print the release notes from the installed version to this bundle; change nothing.

装完后在浏览器里配置 / Then, in the browser:
  系统设置 → Elasticsearch 连接 / Settings → Elasticsearch connection
  AI 配置 / AI settings          大模型地址、key、模型 / model endpoint, key, model
  产品激活 / License             可选,企业版才需要 / optional, Enterprise only

要求 / Requirements: bash 4+, Docker Engine 24+, Docker Compose v2;
同目录下有 / in this directory: docker-compose.prod.yml / docker-compose.sso.yml / Caddyfile / .env.example
离线交付:同目录的 RST-AI-Copilot-for-Elastic-images*.tar(.gz) 自动 docker load。
Offline: RST-AI-Copilot-for-Elastic-images*.tar(.gz) in this directory are docker-loaded automatically.
EOF
}

SITE_ARG="${RST_SITE_ADDRESS:-}"
BUNDLED_ELK=0
NOTES_ONLY=0
while [ $# -gt 0 ]; do
  case "$1" in
    --site) [ $# -ge 2 ] && [ -n "$2" ] || fail "--site 需要一个值 / --site needs a value"
            SITE_ARG="$2"; shift 2 ;;
    --bundled-elk) BUNDLED_ELK=1; shift ;;
    --notes) NOTES_ONLY=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; fail "未知参数 / unknown option: $1" ;;
  esac
done

# ───────────────────────────── 工具函数 ─────────────────────────────
gen_hex_secret() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex 32
  elif [ -r /dev/urandom ]; then
    od -A n -t x1 -N 32 /dev/urandom | tr -d ' \n'
  else
    fail "无 openssl 也无 /dev/urandom,无法生成密钥 / No openssl or /dev/urandom: cannot generate secrets"
  fi
}

gen_password() {  # 16 letters/digits without the easily confused 0 O 1 l I
  local pw=''
  while [ "${#pw}" -lt 16 ]; do
    pw="$pw$(head -c 64 /dev/urandom | LC_ALL=C tr -dc 'A-HJ-NP-Za-km-z2-9')"
  done
  printf '%s' "${pw:0:16}"
}

detect_ip() {  # IPv4 of the default route; else the first of hostname -I
  local ip=''
  if command -v ip >/dev/null 2>&1; then
    ip=$(ip -4 route get 1.1.1.1 2>/dev/null | awk '{for (i = 1; i < NF; i++) if ($i == "src") { print $(i + 1); exit }}')
  fi
  [ -n "$ip" ] || ip=$(hostname -I 2>/dev/null | awk '{print $1}')
  printf '%s' "$ip"
}

default_site() {  # "<IP> <hostname> localhost", deduplicated
  local ip host out='' a
  ip=$(detect_ip)
  host=$(hostname 2>/dev/null || true)
  for a in "$ip" "$host" localhost; do
    [ -n "$a" ] || continue
    case " $out " in *" $a "*) continue ;; esac
    out="${out:+$out }$a"
  done
  printf '%s' "$out"
}

host_utc_offset() {  # +08:00 — how the model reads "today"; UTC if date cannot tell
  local z; z=$(date +%z 2>/dev/null)
  if [[ "$z" =~ ^[+-][0-9]{4}$ ]]; then printf '%s:%s' "${z:0:3}" "${z:3:2}"; else printf '+00:00'; fi
}

compose_default_tag() {  # docker-compose.prod.yml 里 image: 的默认 tag,即这个包的版本
  sed -n 's/.*rst-ai-copilot-for-elastic-gateway:\${GATEWAY_IMAGE_TAG:-\([^}]*\)}.*/\1/p' docker-compose.prod.yml | head -1
}

gateway_image() {  # 刚 load 的 tag,否则回落到包自带的默认 tag
  printf 'rst-ai-copilot-for-elastic-gateway:%s' "${LOADED_GATEWAY_TAG:-$(compose_default_tag)}"
}

admin_password_hash() {  # 用网关镜像自己算 scrypt hash,和登录时的算法一致
  docker run --rm -e PW="$1" "$(gateway_image)" \
    python -c 'import os,sys; from backend.session_auth import hash_password; sys.stdout.write(hash_password(os.environ["PW"]))'
}

escape_compose_dollars() {  # the hash has $; compose needs them doubled
  printf '%s' "$1" | sed 's/\$/\$\$/g'
}

env_get() {  # env_get KEY — last value in .env, empty when absent
  grep -E "^$1=" .env 2>/dev/null | tail -1 | cut -d= -f2- || true
}

set_env() {  # set_env KEY VALUE — replace the line in .env, or append it (mode kept)
  local k="$1" v="$2" tmp
  tmp=$(mktemp) || fail "mktemp 失败 / mktemp failed"
  grep -vE "^$k=" .env > "$tmp" || true
  printf '%s=%s\n' "$k" "$v" >> "$tmp"
  cat "$tmp" > .env && rm -f "$tmp"
}

is_version() { printf '%s' "$1" | grep -Eqx '[0-9]+(\.[0-9]+)*'; }

installed_version() {  # the version this directory runs now; empty on a new install
  local v c
  [ -f .env ] || return 0
  # The container first: an old .env may have no tag (it then follows the compose default).
  for c in rst-ai-copilot-for-elastic-gateway rst-ai-copilot-for-elastic-sso-gateway \
           rst-elastic-ai-copilot-gateway rst-elastic-ai-copilot-sso-gateway; do
    v=$(docker inspect --format '{{.Config.Image}}' "$c" 2>/dev/null) || continue
    v="${v##*:}"; is_version "$v" && { printf '%s' "$v"; return 0; }
  done
  v=$(env_get GATEWAY_IMAGE_TAG)
  is_version "$v" && printf '%s' "$v"
  return 0
}

show_notes() {  # show_notes FROM TO — docs/RELEASE-NOTES.md, versions after FROM up to TO
  local lang=en before='Before you upgrade' none='No release notes found.' head="Update from $1 to $2"
  case "${LC_ALL:-${LANG:-}}" in
    zh*) lang=zh; before='升级前请注意'; none='没有取到更新说明。'; head="从 $1 更新到 $2" ;;
  esac
  banner "$head"
  # Every version newest first (the file's order), with all the "before you upgrade"
  # parts together at the top. A version without a Chinese half falls back to English.
  { tr -d '\r' < docs/RELEASE-NOTES.md 2>/dev/null || true; } | awk -v from="$1" -v to="$2" -v lang="$lang" -v title="$before" -v none="$none" '
    function gt(a, b,   x, y, n, m, i) {
      n = split(a, x, "."); m = split(b, y, "."); if (m > n) n = m
      for (i = 1; i <= n; i++) { if (x[i]+0 > y[i]+0) return 1; if (x[i]+0 < y[i]+0) return 0 }
      return 0
    }
    function flush(   l) {
      if (!on) return
      l = (lang == "zh" && body["zh"] first["zh"] != "") ? "zh" : "en"
      if (first[l] != "") top = top "\n" ver "\n" first[l]
      rest = rest "\n" head "\n" body[l]
      on = 0
    }
    /^## /    { flush(); ver = $2
                if (ver ~ /^[0-9]+(\.[0-9]+)*$/ && gt(ver, from) && !gt(ver, to)) {
                  on = 1; head = $0; l2 = "en"; pre = 0
                  body["en"] = body["zh"] = first["en"] = first["zh"] = ""
                }
                next }
    /^---[ \t]*$/ { flush(); next }
    !on       { next }
    /^<!-- zh -->/ { l2 = "zh"; pre = 0; next }
    /^### /   { pre = ($0 == "### Before you upgrade" || $0 == "### 升级前请注意"); if (pre) next }
    /^[ \t]*$/ { next }
    pre       { first[l2] = first[l2] $0 "\n"; next }
              { body[l2] = body[l2] $0 "\n" }
    END       { flush()
                if (top != "") print "### " title "\n" top
                print (rest != "" ? rest : none) }'
}

# ───────────────────────────── 全局状态 ─────────────────────────────
ELK_NEW_VERSION='9.5.3'
COMPOSE_FILE='docker-compose.prod.yml'
PROFILES=()
SITE_ADDR=''
ADMIN_PW=''             # set only when this run generated it
PW_FILE='initial-admin-password.txt'
LOADED_GATEWAY_TAG=''   # gateway image tag captured from `docker load`
UPGRADE_FROM=''         # set when this run replaces an older (or newer) version
UPGRADE_TO=''
UPGRADE_STARTED=''
NOT_HEALTHY=0

# ───────────────────────────── 步骤 ─────────────────────────────
preflight() {
  banner "[1/6] 预检 / Preflight"
  command -v docker >/dev/null 2>&1 || fail "未找到 docker。请装 Docker Engine 24+。 / docker not found: install Docker Engine 24+."
  local dv
  dv=$(docker version --format '{{.Server.Version}}' 2>/dev/null) || \
    fail "docker daemon 不可达。确认 Docker 已起来,且当前用户能访问 docker socket(可能要 sudo 或加入 docker 组)。 / Docker daemon unreachable: start Docker and make sure this user can use the docker socket (sudo or the docker group)."
  ok "Docker $dv"

  docker compose version >/dev/null 2>&1 || \
    fail "未找到 docker compose v2(旧版 docker-compose 不支持)。 / docker compose v2 not found (legacy docker-compose is not supported)."
  ok "Compose $(docker compose version --short 2>/dev/null)"

  local f
  for f in docker-compose.prod.yml docker-compose.sso.yml Caddyfile .env.example; do
    [ -f "$f" ] && ok "$f" || fail "缺失 / missing: $f(确认在交付包目录运行 / run from the unpacked bundle directory)"
  done

  # ── machine-id —— 容器硬件指纹源(license 激活要用) ────────────────────────
  # 这个文件挂进容器作 /etc/machine-id;slim 镜像里它是空的,docker veth 的 MAC
  # 又被 SDK 当作随机地址拒掉,不挂进去就 "no hardware identifier available"。
  # 千万别二次生成 —— 文件变 = 硬件指纹变 = license 要重激活。
  mkdir -p state
  if [ ! -s state/machine-id ]; then
    if command -v openssl >/dev/null 2>&1; then
      openssl rand -hex 16 > state/machine-id
    else
      head -c 16 /dev/urandom | od -A n -t x1 -N 16 | tr -d ' \n' > state/machine-id
    fi
    ok "生成 state/machine-id(容器硬件指纹源) / created state/machine-id (host fingerprint source)"
  else
    ok "复用已有 state/machine-id / reusing state/machine-id"
  fi
  # 644 而不是 600:脚本通常以 root 跑,网关进程却是 uid 10001,600 会让它读不到
  # /etc/machine-id → "no hardware identifier available",license 永远激活不了。
  # 这个值不是秘密(只要求不变),所以可读没关系。老安装也顺手修掉。
  chmod 644 state/machine-id

  # ── server_guid —— 指纹的另一半 ──────────────────────────────────────────
  # 硬件指纹 = machine-id + server_guid。1.1.21 前 server_guid 只存在 gateway_state
  # 卷里,卷一丢指纹就变。现在和 machine-id 放一起;老安装先把卷里的原值抄出来,别生成新的。
  if [ ! -s state/server_guid ]; then
    # exec 优先:docker cp 落到 WSL / Docker Desktop 的 bind 目录会报 mount 错;
    # cp 兜底:容器已经停了 exec 不了,cp 还能从停着的容器里拿。
    local c
    # Pre-1.2.21 containers carry the old name.
    for c in rst-ai-copilot-for-elastic-gateway rst-ai-copilot-for-elastic-sso-gateway \
             rst-elastic-ai-copilot-gateway rst-elastic-ai-copilot-sso-gateway; do
      docker exec "$c" cat /app/state/server_guid > state/server_guid 2>/dev/null \
        || docker cp "$c:/app/state/server_guid" state/server_guid >/dev/null 2>&1
      [ -s state/server_guid ] && break
    done
    if [ -s state/server_guid ]; then
      ok "server_guid 从旧 gateway_state 卷迁出(指纹不变) / server_guid migrated from the old volume (fingerprint unchanged)"
    else
      if command -v uuidgen >/dev/null 2>&1; then uuidgen | tr 'A-Z' 'a-z' > state/server_guid
      else cat /proc/sys/kernel/random/uuid > state/server_guid; fi
      ok "生成 state/server_guid(容器指纹另一半) / created state/server_guid (second half of the fingerprint)"
    fi
  else
    ok "复用已有 state/server_guid / reusing state/server_guid"
  fi
  chmod 644 state/server_guid
}

load_images_if_present() {
  banner "[2/6] 镜像 / Images"
  shopt -s nullglob
  # elk-images: an ES + Kibana archive an operator made with `docker save` for
  # bundled-elk offline (the Release no longer ships one).
  local tarballs=( RST-AI-Copilot-for-Elastic-images*.tar.gz RST-AI-Copilot-for-Elastic-images*.tgz RST-AI-Copilot-for-Elastic-images*.tar \
                   RST-AI-Copilot-for-Elastic-elk-images*.tar.gz \
                   copilot-images*.tar.gz copilot-images*.tgz copilot-images*.tar )   # 后 3 个:旧命名兼容
  shopt -u nullglob
  if [ "${#tarballs[@]}" -eq 0 ]; then
    ok "未发现离线镜像包(将使用主机已有镜像) / no image archive found (using images already on this host)"
    return 0
  fi
  # Load every bundle found, not just the first glob match: an upgrade unpacks
  # the new tarball over the same directory, so the old images-1.1.20.tar is
  # still there and sorts first — loading only [0] re-loaded the OLD image.
  local t load_out all_out=''
  for t in "${tarballs[@]}"; do
    say "发现离线包 / loading ${C_BOLD}$t${C_RESET} ..."
    if [[ "$t" =~ \.(gz|tgz)$ ]]; then
      load_out=$(gunzip -c "$t" | docker load) || fail "docker load 失败 / docker load failed"
    else
      load_out=$(docker load < "$t") || fail "docker load 失败 / docker load failed"
    fi
    say "$load_out"
    all_out+="$load_out"$'\n'
  done
  # The newest gateway tag loaded; start_stack pins GATEWAY_IMAGE_TAG to it so a
  # newer bundle never starts the tag an older .env names.
  LOADED_GATEWAY_TAG=$(printf '%s\n' "$all_out" \
    | grep -oE 'rst-ai-copilot-for-elastic-gateway:[^ ]+' | cut -d: -f2- | sort -V | tail -1)
  ok "镜像加载完毕 / images loaded${LOADED_GATEWAY_TAG:+ (gateway tag: $LOADED_GATEWAY_TAG)}"
}

write_env() {
  banner "[3/6] 配置 / Configuration"
  if [ -f .env ]; then
    ok "保留已有 .env(重装 / 升级不动现有配置和数据) / keeping the existing .env (configuration and data untouched)"
    if [ -n "$SITE_ARG" ]; then
      set_env CADDY_SITE_ADDRESS "$SITE_ARG"
      set_env CADDY_DEFAULT_SNI "${SITE_ARG%% *}"
      ok "访问地址改为 / access address set to: $SITE_ARG"
    fi
    [ -n "$(env_get OIDC_ISSUER_URL)" ] && COMPOSE_FILE='docker-compose.sso.yml'
    { [ -n "$(env_get RST_ELK_VERSION)" ] || [ "$(env_get ES_URL)" = 'http://elasticsearch:9200' ]; } \
      && PROFILES=(--profile bundled-elk)
    [ "$BUNDLED_ELK" = 1 ] && [ "${#PROFILES[@]}" -eq 0 ] \
      && warn "已有 .env,忽略 --bundled-elk / existing .env: --bundled-elk ignored"
    SITE_ADDR=$(env_get CADDY_SITE_ADDRESS)
    return 0
  fi

  SITE_ADDR="${SITE_ARG:-$(default_site)}"
  [ -n "$SITE_ADDR" ] || SITE_ADDR=localhost

  docker image inspect "$(gateway_image)" >/dev/null 2>&1 \
    || fail "本机没有镜像 / image missing: $(gateway_image) —— 确认交付包里的 RST-AI-Copilot-for-Elastic-images-*.tar 在本目录 / make sure the bundle's image archive is in this directory"
  local gateway_secret admin_token userdb_pw admin_hash elk_version=''
  gateway_secret=$(gen_hex_secret)
  admin_token=$(gen_hex_secret)
  # compose 里 userdb 服务是常驻的,POSTGRES_PASSWORD 是硬性要求。
  userdb_pw=$(gen_hex_secret)
  ADMIN_PW=$(gen_password)
  admin_hash=$(admin_password_hash "$ADMIN_PW")
  [[ "$admin_hash" == *\$* ]] || fail "算不出管理员密码 hash(网关镜像加载了吗?) / could not hash the admin password (is the gateway image loaded?)"

  if [ "$BUNDLED_ELK" = 1 ]; then
    PROFILES=(--profile bundled-elk)
    # A host that already has bundled ES data keeps 8.12.2 — ES 9 cannot open
    # 8.x data without an 8.19 hop (deploy/rst-elk-upgrade.sh).
    elk_version=$ELK_NEW_VERSION
    if [ -n "$(docker volume ls -q --filter label=com.docker.compose.volume=es_data 2>/dev/null)" ]; then
      elk_version='8.12.2'
      warn "发现已有的自带 ES 数据卷,沿用 8.12.2(升级用 deploy/rst-elk-upgrade.sh) / existing bundled ES data: keeping 8.12.2 (upgrade with deploy/rst-elk-upgrade.sh)"
    fi
  fi

  umask 077
  {
    echo "# Generated by deploy.sh on $(date '+%Y-%m-%d %H:%M:%S')."
    echo "# Elasticsearch、大模型、license 都在网页里配置(系统设置 → Elasticsearch 连接 / AI 配置 / 产品激活),"
    echo "# 不用写在这里。 / Elasticsearch, models and the license are set in the web UI, not here."
    echo ""
    echo "# ── 网关内部密钥(自动生成,不要外传)/ internal secrets ──"
    echo "RST_GATEWAY_SHARED_SECRET=$gateway_secret"
    echo "RST_ADMIN_TOKEN=$admin_token"
    echo ""
    echo "# ── 管理员 admin 的初始密码(登录后在「用户」里改)/ initial admin password (change it on the Users page) ──"
    echo "# hash 里有 \$,compose 读 .env 会当变量展开,所以写成 \$\$。"
    echo "RST_ADMIN_PASSWORD_HASH=$(escape_compose_dollars "$admin_hash")"
    echo ""
    echo "# ── 用户表(compose 自带的 Postgres;多账号 / 三档角色靠它)/ bundled user database ──"
    echo "RST_USER_DB_PASSWORD=$userdb_pw"
    echo "RST_USER_DB_URL=postgresql://rst:$userdb_pw@userdb:5432/rst_users"
    echo ""
    echo "# ── 访问地址(Caddy 自签证书签发给这些名字;换地址: ./deploy.sh --site \"<域名或IP>\")──"
    echo "CADDY_SITE_ADDRESS=$SITE_ADDR"
    echo "CADDY_DEFAULT_SNI=${SITE_ADDR%% *}"
    echo ""
    echo "# 模型理解「今天/昨天」用的时区,取自本机 / UTC offset the model reads today/yesterday in (from this host)"
    echo "RST_TIMEZONE=$(host_utc_offset)"
    if [ -n "$elk_version" ]; then
      echo ""
      echo "# ── 自带 Elasticsearch + Kibana(--profile bundled-elk)──"
      echo "ES_URL=http://elasticsearch:9200"
      echo "KIBANA_URL=http://kibana:5601"
      echo "RST_ELK_VERSION=$elk_version"
    fi
    echo ""
    echo "# ── 可选调优(按需取消注释)/ optional ──"
    echo "# LLM_TIMEOUT_S=180"
    echo "# RST_RATELIMIT_GENERATE=30"
    echo "# RST_MASKING_MODE=cloud   # cloud / private / airgapped"
  } > .env
  chmod 600 .env
  printf 'admin\n%s\n' "$ADMIN_PW" > "$PW_FILE"
  chmod 600 "$PW_FILE"
  umask 022
  ok ".env 已生成(权限 600) / .env written (mode 600)"
  ok "访问地址 / access address: $SITE_ADDR"
}

start_stack() {
  banner "[4/6] 启动 / Start"

  # Pin the image tag to the loaded bundle. The tag must be UPDATED, not only
  # written when absent: unpacking a newer bundle over the same directory and
  # re-running would otherwise start the OLD version and still say "complete".
  if [ -n "$LOADED_GATEWAY_TAG" ]; then
    local cur_tag; cur_tag=$(env_get GATEWAY_IMAGE_TAG)
    if [ "$cur_tag" != "$LOADED_GATEWAY_TAG" ]; then
      set_env GATEWAY_IMAGE_TAG "$LOADED_GATEWAY_TAG"
      ok "GATEWAY_IMAGE_TAG: ${cur_tag:-(default)} → $LOADED_GATEWAY_TAG"
    fi
  fi

  # Every image the compose file starts must be on this host; say which one is
  # not instead of letting compose time out on Docker Hub on an offline host.
  local -a missing=()
  local img
  while IFS= read -r img; do
    [ -n "$img" ] || continue
    docker image inspect "$img" >/dev/null 2>&1 || missing+=("$img")
  done < <(docker compose -f "$COMPOSE_FILE" "${PROFILES[@]}" config --images 2>/dev/null)
  if [ "${#missing[@]}" -gt 0 ]; then
    warn "以下镜像本机没有,尝试在线拉取 / images missing on this host, trying to pull: ${missing[*]}"
    for img in "${missing[@]}"; do
      docker pull "$img" >/dev/null 2>&1 && { ok "$img"; continue; }
      fail "拉取失败 / pull failed: $img —— 离线主机请在联网机器上 docker pull + docker save,拷过来 docker load 后重新执行 ./deploy.sh / offline: docker pull + docker save it elsewhere, docker load it here, re-run ./deploy.sh"
    done
  fi

  # Containers already there (re-run / upgrade): recreate so a changed Caddyfile
  # or compose file takes effect too.
  local -a extra_args=()
  if [ "$(docker compose -f "$COMPOSE_FILE" "${PROFILES[@]}" ps -q 2>/dev/null | grep -c . || true)" -gt 0 ]; then
    extra_args=(--force-recreate)
  fi

  say "docker compose -f $COMPOSE_FILE ${PROFILES[*]} up -d ${extra_args[*]}"
  docker compose -f "$COMPOSE_FILE" "${PROFILES[@]}" up -d "${extra_args[@]}" \
    || fail "docker compose up 失败 / failed —— 查 / see 'docker compose -f $COMPOSE_FILE logs'"

  say "等待服务 healthy(最多 90s) / waiting for healthy services (up to 90s)..."
  local i healthy=0 statuses bad total
  for i in $(seq 1 45); do
    statuses=$(docker compose -f "$COMPOSE_FILE" "${PROFILES[@]}" ps \
      --format '{{.Service}} {{.Health}} {{.State}}' 2>/dev/null)
    total=$(printf '%s\n' "$statuses" | grep -c . || true)
    bad=$(printf '%s\n' "$statuses" \
      | awk 'NF >= 3 && ($3 != "running" || ($2 != "healthy" && $2 != ""))' | wc -l)
    if [ "$total" -gt 0 ] && [ "$bad" = '0' ]; then healthy=1; break; fi
    sleep 2
  done
  if [ "$healthy" = '1' ]; then
    ok "全部服务 running / healthy — all services running / healthy"
  else
    NOT_HEALTHY=1
    warn "部分服务尚未 healthy / some services are not healthy yet —— 查 / see 'docker compose -f $COMPOSE_FILE logs gateway'"
  fi
}

# One-click online updates: a root systemd service runs deploy/rst-update.sh
# --serve and installs what an admin clicks in Settings. Only the prod compose
# mounts the release staging; without root or systemd the manual
# `sudo ./deploy/rst-update.sh` keeps working.
install_updater_service() {
  banner "[5/6] 一键升级服务 / One-click updater"
  local prof='' cmd
  if [ "$COMPOSE_FILE" != 'docker-compose.prod.yml' ] || [ ! -f deploy/rst-update.sh ]; then
    ok "不适用,跳过 / not applicable, skipped"
    return 0
  fi
  [ "${#PROFILES[@]}" -gt 0 ] && prof='bundled-elk'
  cmd="COMPOSE_FILE=$COMPOSE_FILE${prof:+ COMPOSE_PROFILES=$prof} bash deploy/rst-update.sh --install-service"
  if [ "$(id -u)" != 0 ] || ! command -v systemctl >/dev/null 2>&1; then
    warn "未以 root 运行或没有 systemd,跳过。要在网页上一键升级,请执行 / not root or no systemd, skipped; for one-click updates run:"
    say "    sudo env $cmd"
    return 0
  fi
  if env COMPOSE_FILE="$COMPOSE_FILE" ${prof:+COMPOSE_PROFILES="$prof"} bash deploy/rst-update.sh --install-service; then
    ok "一键升级服务已启动(「系统设置 → 在线更新」) / one-click updater running (Settings → Online update)"
  else
    warn "一键升级服务未装上,之后可执行 / updater not installed; later run: sudo env $cmd"
  fi
}

summary() {
  banner "${C_GREEN}[6/6] 部署完成 / Deployment complete${C_RESET}"
  say ""
  local running_tag a
  running_tag="$(docker inspect --format '{{.Config.Image}}' rst-ai-copilot-for-elastic-gateway 2>/dev/null)"
  say "${C_BOLD}运行版本 / Running${C_RESET}: ${running_tag:-未知 / unknown}"
  say ""
  say "${C_BOLD}浏览器打开 / Open${C_RESET}(自签证书,首次需要点「继续访问」/ self-signed certificate, accept it once):"
  for a in $SITE_ADDR; do say "    https://$a/v2/"; done
  say ""
  if [ "$COMPOSE_FILE" = 'docker-compose.prod.yml' ]; then
    say "${C_BOLD}登录 / Login${C_RESET}:"
    if [ -n "$ADMIN_PW" ]; then
      say "    账号 / user      admin"
      say "    密码 / password  ${C_BOLD}$ADMIN_PW${C_RESET}"
      say "    (也存在 / also in $PWD/$PW_FILE;登录后请在「用户」里改密码,然后删掉这个文件"
      say "     / change the password on the Users page after logging in, then delete the file)"
    elif [ -s "$PW_FILE" ]; then
      say "    初始账号密码见 / initial credentials: $PWD/$PW_FILE(改过密码就用改过的 / or the one you changed it to)"
    else
      say "    沿用原来的账号密码 / unchanged"
    fi
    say ""
  fi
  say "${C_BOLD}接下来在网页里 / Next, in the browser${C_RESET}:"
  say "    1. 系统设置 → Elasticsearch 连接:填地址和账号,测试通过后保存 / Settings → Elasticsearch connection"
  say "    2. AI 配置:添加大模型供应商(地址、key、模型) / AI settings: add a model provider"
  say "    3. 产品激活:可选,企业版才需要 / License: optional, Enterprise only"
  say "    文档 / Docs: docs/DEPLOYMENT.md (中文), docs/DEPLOYMENT.en.md (English)"
  say ""
  say "${C_BOLD}排障 / Troubleshooting${C_RESET}: docker compose -f $COMPOSE_FILE ${PROFILES[*]} logs gateway caddy"
  say ""
}

# What this run is about to replace. Only the bundle's own images count: re-running
# deploy.sh without them restarts the version .env names.
detect_upgrade() {
  local to
  UPGRADE_FROM=$(installed_version)
  to=$(compose_default_tag)
  [ -n "$UPGRADE_FROM" ] && is_version "$to" && [ "$UPGRADE_FROM" != "$to" ] || { UPGRADE_FROM=''; return 0; }
  UPGRADE_TO=$to
  UPGRADE_STARTED=$(date -u +%Y-%m-%dT%H:%M:%SZ)
}

# The console's update history. Needs to write next to the root updater's status, so
# without root the gateway only notes the version change itself (backend/release_history.py).
FAIL_REASON=''
record_upgrade() {  # record_upgrade EXIT_CODE — from the EXIT trap
  local state=succeeded msg='' method=offline
  [ -n "$UPGRADE_FROM" ] && [ -f deploy/rst-update.sh ] || return 0
  # Slow is not failed: the new version is in place and this run ends with a warning.
  [ "$NOT_HEALTHY" = 0 ] || msg='some services were not healthy within 90 s'
  [ "$1" = 0 ] || { state=failed; msg=$FAIL_REASON; }
  [ "${RST_DEPLOY_METHOD:-}" != cli ] || method=cli
  bash deploy/rst-update.sh --record "$method" "$state" "$UPGRADE_FROM" "$UPGRADE_TO" \
    "$(installed_version)" "$UPGRADE_STARTED" docs/RELEASE-NOTES.md "$msg" >/dev/null 2>&1 || true
}

# ───────────────────────────── main ─────────────────────────────
if [ "$NOTES_ONLY" = 1 ]; then
  detect_upgrade
  if [ -n "$UPGRADE_FROM" ]; then show_notes "$UPGRADE_FROM" "$UPGRADE_TO"
  else say "没有可更新的内容:新装,或已是这个版本 / Nothing to update: a new install, or already this version ($(compose_default_tag))"; fi
  exit 0
fi
banner "${C_BOLD}RST AI Copilot for Elastic${C_RESET} — 一键部署 / one-command deployment ($(compose_default_tag))"
preflight
detect_upgrade
if [ -n "$UPGRADE_FROM" ]; then
  trap 'record_upgrade $?' EXIT
  show_notes "$UPGRADE_FROM" "$UPGRADE_TO"
fi
load_images_if_present
write_env
start_stack
install_updater_service
summary

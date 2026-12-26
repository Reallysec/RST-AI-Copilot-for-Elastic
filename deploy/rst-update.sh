#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
# rst-update.sh — host-side installer for a STAGED release (design §8/§9/§10).
#
# The gateway (release_store.py, P3) has already downloaded the release into
# $RELEASE_DIR/staging. This script — which runs on the host as root, NOT in a
# container, so it can drive docker/compose — verifies it again HERE, loads the
# image, switches the compose tag, and health-checks the new container, rolling
# back on any failure.
#
# Nothing the gateway wrote is trusted: the gateway is the internet-facing part
# and owns $RELEASE_DIR, so if it were compromised, anything it staged would be
# attacker input that root then executes. The host checks the signed manifest
# (staging/manifest.token) against the release public key embedded below,
# re-hashes a private copy of the delivery bundle against it, and takes the
# version and the image only from that verified bundle.
#
# The compose files and Caddyfiles are vendor-owned and come from the same
# verified bundle (so an online update carries new mounts / TLS settings, not
# only the image). The copy being replaced is kept as <file>.bak and put back
# on rollback. .env and ./certs are the customer's and are never touched.
#
# After a successful install it replaces itself with the verified bundle's copy
# (effective on the next run). If the staged release needs a newer installer
# than this one (min_updater_version > UPDATER_VERSION) it refuses with an
# actionable message instead.
#
# One-click updates (1.2.25+): `--install-service` installs a root systemd unit
# that runs `--serve`. The daemon watches $RELEASE_DIR/spool/request.json, which
# the gateway writes when an admin clicks Install / Roll back. From that file it
# takes only the action and the version; everything else is verified here as for
# a manual run. Progress goes to $STATE_DIR/public/status.json, a root-owned
# directory the gateway mounts READ-ONLY, so a compromised gateway can ask for an
# update but cannot forge its outcome. The design follows RST AI Fabric's updater.
#
# Usage:
#   rst-update.sh                    install the staged release (health-gated)
#   rst-update.sh --rollback         revert to the previous installed version
#   rst-update.sh --prune-old        docker image rm the previous image (manual)
#   rst-update.sh --install-service  install + start the one-click updater (systemd)
#   rst-update.sh --serve            the daemon itself (systemd runs this)
#
# Config (env, with sane defaults):
#   RELEASE_DIR   staged release dir              (default ./release)
#   COMPOSE_FILE  compose file                    (default docker-compose.prod.yml)
#   ENV_FILE      compose .env (holds the tag)    (default .env)
#   SERVICE       compose service to restart      (default gateway)
#   HEALTH_URL    health endpoint                 (default http://127.0.0.1:8080/healthz)
#   IMAGE_REPO    image repo (tag appended)       (default rst-ai-copilot-for-elastic-gateway)
#   TAG_VAR       .env key holding the image tag  (default GATEWAY_IMAGE_TAG)
set -euo pipefail

# This installer's capability version. Bump when the install flow gains a step
# (e.g. a data migration) that older scripts can't perform. A staged release
# whose manifest requires a higher min_updater_version is refused (§8).
UPDATER_VERSION="${UPDATER_VERSION:-1}"

RELEASE_DIR="${RELEASE_DIR:-./release}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
ENV_FILE="${ENV_FILE:-.env}"
SERVICE="${SERVICE:-gateway}"
# Health probe. Default is the CONTAINER's own healthcheck, not an HTTP port:
# docker-compose.prod.yml publishes no ports for the gateway (only Caddy binds
# 80/443), so the previous default of http://127.0.0.1:8080/healthz could never
# connect. Every online update therefore failed its gate and rolled back, and
# the operator read that as "the new release is broken" — the rollback path was
# the only one ever exercised. Set HEALTH_URL to probe over HTTP instead
# (Caddy exposes /healthz without auth, so HEALTH_URL=https://127.0.0.1/healthz
# with CURL='curl -k' works).
HEALTH_URL="${HEALTH_URL:-}"
IMAGE_REPO="${IMAGE_REPO:-rst-ai-copilot-for-elastic-gateway}"
APP_ID="rst_elastic_ai_copilot"
# Release signing key, public half (same as app/backend/signed_token.py).
# RELEASE_PUBKEY (a PEM path) replaces it for tests; sudo drops the caller's
# environment by default, and the gateway can't set root's anyway.
RELEASE_PUBKEY="${RELEASE_PUBKEY:-}"
EMBEDDED_PUBKEY='-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAlmVdJtyICgBSF22d0P6K
D7Mv6XXsBwbzN3og+ZGLBphZpeeI0EP0gFedeuuLFeQ0kduCMIRQqlEYvbqc/3Aa
/WgjjW+2Ype4fgc2j9UQqZkj2Wp+Cl2v+GvXoLBGh2QQm0dEn7sBHmMTiGTzLdzT
Hv+k0LH9TFxR3UffJ2bh8lpW6jNJMospiRg3VC5jcTefw4mYjWa8v4RYPYDUqUDh
MjFSz+8yhSeQ3O2sgg233hY2Ufjg85vxOSpCiss+0IjRBDJXtid+dmf/Y79f1svg
xCS9FPap4xO+q3FgMWebN0NoZnPZ4YeiyjHywle5HcccaZGCyL6PRwbccOYWmBsl
Dh2qjip6Jr9+BTbmDjVmzYegoulYCrBlsu0aJWoZZOz/eRYQaHKUhQSvSJN1QNre
msED2UZlPxyXTSqWISoHn9bKFAk5X7IJF2OmXvXsS8QqBAmjv9fHMGVTN8BkCWnM
H5upBkZVgUOLSzI7EXxrUgD4Nb2BPquA7sfU8BrMFfYxAgMBAAE=
-----END PUBLIC KEY-----'
WORK=""
TAG_VAR="${TAG_VAR:-GATEWAY_IMAGE_TAG}"
# Health-check tuning (ops may relax on slow hosts; tests drive them tight).
HEALTH_INTERVAL="${HEALTH_INTERVAL:-5}"   # seconds between probes
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-120}"   # total budget
HEALTH_STREAK="${HEALTH_STREAK:-3}"       # consecutive 200s required

# Stack files the bundle owns, synced into the install dir (next to .env).
STACK_FILES="docker-compose.prod.yml docker-compose.sso.yml Caddyfile Caddyfile.sso"
STACK_DIR="$(dirname "$ENV_FILE")"
STACK_CHANGED=0
CADDY_CHANGED=0

STAGING="$RELEASE_DIR/staging"
# Root's own records live OUTSIDE $RELEASE_DIR. The gateway owns that directory
# (./release is mounted into it read-write), so state kept there was attacker
# input: a version string root fed into sed, a symlink root wrote through, a
# lock the gateway could hold forever. Up to 1.2.23 they were kept there; the
# first run imports them once (validated, symlinks ignored) — see migrate_state.
STATE_DIR="${STATE_DIR:-$STACK_DIR/.rst-update}"
INSTALLED="$STATE_DIR/installed.json"  # what we last installed (+ previous)
FAILED="$STATE_DIR/failed.json"
ROLLBACK_ENV="$STATE_DIR/rollback.env"
LOCKDIR="$STATE_DIR/.lock"             # mkdir = atomic cross-platform lock
# Pre-update dumps of the bundled user database: hold password hashes, root-only.
BACKUP_DIR="$STATE_DIR/backups"
BACKUP_KEEP="${BACKUP_KEEP:-3}"
# One-click updater (--serve). SPOOL is gateway-writable input; PUBLIC_DIR is
# root-written output the gateway mounts read-only (docker-compose.prod.yml).
SPOOL="$RELEASE_DIR/spool"
PUBLIC_DIR="$STATE_DIR/public"
STATUS="$PUBLIC_DIR/status.json"
# One record per update for the console's update history: <id>.json (flat strings) and
# <id>.md (the release notes of the version being installed). Root writes it and never
# reads it back; the gateway sees it read-only with the rest of PUBLIC_DIR.
HISTORY_DIR="$PUBLIC_DIR/history"
HISTORY_KEEP="${HISTORY_KEEP:-10}"
HIST_ID=""                              # set while an update is being recorded
LAST_ERROR=""
SERVE_POLL="${SERVE_POLL:-2}"
SERVE_ONCE="${SERVE_ONCE:-0}"           # tests: handle one request, then exit
UNIT_NAME="${UNIT_NAME:-rst-ai-copilot-for-elastic-updater}"
SYSTEMD_DIR="${SYSTEMD_DIR:-/etc/systemd/system}"
GATEWAY_UID="${GATEWAY_UID:-10001}"     # the gateway container's user
# Set inside a --serve job: steps are then reported to $STATUS.
JOB_ID="${JOB_ID:-}"
EXPECT_IMAGE=""

# Allow tests / non-standard hosts to override the binaries.
DOCKER="${DOCKER:-docker}"
COMPOSE="${COMPOSE:-$DOCKER compose}"
CURL="${CURL:-curl}"

log()  { printf '[rst-update] %s\n' "$*" >&2; }
die()  { LAST_ERROR="$*"; log "ERROR: $*"; exit 1; }

# --- tiny JSON reader (no jq dependency on the host) -----------------------
# Extracts a top-level string/number value for a key from a flat-ish JSON blob.
json_str() { # json_str <file> <key>
  sed -n "s/.*\"$2\"[[:space:]]*:[[:space:]]*\"\([^\"]*\)\".*/\1/p" "$1" | head -1
}

# Lock owner = "<pid> <start time> <boot id>". A bare pid is not enough: after a
# power loss the daemon often comes back with the very pid it had, and `kill -0`
# then says the dead job's lock is "held". The start time and boot id (from
# /proc; empty where there is none) tell a reused pid from the real owner.
proc_start() { [ -r "/proc/$1/stat" ] && sed 's/^.*) //' "/proc/$1/stat" | awk '{print $20}'; return 0; }
boot_id() { cat /proc/sys/kernel/random/boot_id 2>/dev/null || true; }
lock_owner() { printf '%s %s %s\n' "$BASHPID" "$(proc_start "$BASHPID")" "$(boot_id)"; }
lock_is_stale() {
  local pid start boot
  read -r pid start boot < "$LOCKDIR/pid" 2>/dev/null || return 1
  printf '%s' "$pid" | grep -Eqx '[0-9]+' || return 1
  [ -z "$boot" ] || [ "$boot" = "$(boot_id)" ] || return 0   # rebooted since
  kill -0 "$pid" 2>/dev/null || return 0                     # owner gone
  [ -z "$start" ] || [ "$start" = "$(proc_start "$pid")" ] || return 0  # pid reused
  return 1
}

lock() {
  mkdir -p "$STATE_DIR" 2>/dev/null \
    || die "cannot create $STATE_DIR — $STACK_DIR is not writable by $(id -un); run with sudo"
  if ! mkdir "$LOCKDIR" 2>/dev/null; then
    [ -d "$LOCKDIR" ] || die "cannot create $LOCKDIR — not writable by $(id -un); run with sudo"
    # A run killed hard (power loss, SIGKILL) never reached its EXIT trap, and the
    # lock used to block every later update until someone deleted it by hand.
    if lock_is_stale; then
      log "removing a stale lock left by $(cat "$LOCKDIR/pid" 2>/dev/null)"
      rm -f "$LOCKDIR/pid"; rmdir "$LOCKDIR" 2>/dev/null || true
      mkdir "$LOCKDIR" 2>/dev/null || die "another rst-update is running (lock $LOCKDIR held); aborting"
    else
      die "another rst-update is running (lock $LOCKDIR held); aborting"
    fi
  fi
  # $BASHPID, not $$: inside a --serve job $$ is the daemon, which outlives the job.
  lock_owner > "$LOCKDIR/pid"
  trap 'finish_cli_record $?; rm -f "$LOCKDIR/pid"; rmdir "$LOCKDIR" 2>/dev/null || true; [ -z "$WORK" ] || rm -rf "$WORK"' EXIT
  migrate_state
}

# --- one-click job status (only inside a --serve job) ----------------------
# status.json is flat strings (the gateway reads it; no jq on the host). Values
# are scrubbed of quotes, backslashes and control characters before writing.
json_safe() { printf '%s' "$1" | tr -d '"\\' | tr '\000-\037' ' ' | cut -c1-500; }
write_status() { # write_status <state> <step> [message]
  [ -n "$JOB_ID" ] || return 0
  mkdir -p "$PUBLIC_DIR"
  local tmp="$PUBLIC_DIR/.status.$$"
  write_json "$tmp" \
    "job_id=$JOB_ID" "action=${JOB_ACTION:-install}" "state=$1" "step=$2" \
    "version_from=${JOB_FROM:-}" "version_to=${JOB_TO:-}" \
    "requested_by=$(json_safe "${JOB_BY:-}")" "started_at=${JOB_STARTED:-}" \
    "finished_at=$( case "$1" in running) ;; *) now_iso ;; esac )" \
    "backup_file=$(json_safe "$(basename "${BACKUP_FILE:-}")")" \
    "message=$(json_safe "${3:-}")" "updater_version=$UPDATER_VERSION"
  chmod 644 "$tmp" 2>/dev/null || true
  mv -f "$tmp" "$STATUS"
}
step() { log "step: $1"; write_status running "$1"; }

# --- update history (see HISTORY_DIR) --------------------------------------
# Our own id, never one from a request: a reused id would overwrite an older record.
new_hist_id() { printf '%s-%s' "$(date -u +%Y%m%dT%H%M%SZ)" "$BASHPID"; }

save_notes() { # <file> — the notes of the release being installed, for the record
  [ -n "$HIST_ID" ] && [ -s "$1" ] || return 0
  mkdir -p "$HISTORY_DIR" 2>/dev/null && chmod 755 "$HISTORY_DIR" 2>/dev/null \
    && head -c 524288 -- "$1" > "$HISTORY_DIR/$HIST_ID.md" 2>/dev/null \
    && chmod 644 "$HISTORY_DIR/$HIST_ID.md" 2>/dev/null \
    || log "WARNING: could not keep the release notes for the update history"
}

# Never fails the update: a full disk loses the record, not the installation.
record_history() { # <state> <message> <method> <action> <from> <to> <version now> <operator> <started_at> [job id]
  local tmp="$HISTORY_DIR/.$HIST_ID.tmp" old v
  [ -n "$HIST_ID" ] || return 0
  for v in "$5" "$6" "$7"; do valid_tag "$v" || return 0; done
  # Nothing was going to change, or it went to an unknown version (the compose default).
  [ -n "$6" ] && [ "$5" != "$6" ] || return 0
  if mkdir -p "$HISTORY_DIR" 2>/dev/null && chmod 755 "$PUBLIC_DIR" "$HISTORY_DIR" 2>/dev/null \
     && write_json "$tmp" \
          "job_id=${10:-}" "action=$4" "state=$1" "method=$3" \
          "version_from=$5" "version_to=$6" "version_now=$7" \
          "requested_by=$(json_safe "$8" | tr -cd 'A-Za-z0-9@._+-' | cut -c1-120)" \
          "started_at=$9" "finished_at=$(now_iso)" "message=$(json_safe "$2")" \
     && chmod 644 "$tmp" && mv -f "$tmp" "$HISTORY_DIR/$HIST_ID.json"; then
    # Ids start with the time, so names sort by age.
    ls -1 "$HISTORY_DIR" 2>/dev/null | sed -n 's/^\([0-9TZ]*-[0-9]*\)\.json$/\1/p' | sort -r \
      | tail -n +"$((HISTORY_KEEP + 1))" | while IFS= read -r old; do
          rm -f -- "$HISTORY_DIR/$old.json" "$HISTORY_DIR/$old.md"
        done || true
  else
    rm -f "$tmp" 2>/dev/null || true
    log "WARNING: could not write the update history"
  fi
  return 0
}

# A run by hand is recorded from the point where it starts changing things: a refusal
# before that is an answer on the terminal, not an update.
begin_cli_record() { # <action>
  [ -z "$JOB_ID" ] || return 0
  HIST_ID="$(new_hist_id)"; CLI_ACTION="$1"; CLI_STARTED="$(now_iso)"
}
finish_cli_record() { # <exit code> — from the EXIT trap
  [ -z "$JOB_ID" ] && [ -n "$HIST_ID" ] || return 0
  local state=succeeded
  [ "$1" = 0 ] || { state=failed; [ "${REVERTED:-0}" = 0 ] || state=rolled_back; }
  [ "$state" != succeeded ] || LAST_ERROR=""
  record_history "$state" "$LAST_ERROR" cli "$CLI_ACTION" "${JOB_FROM:-}" "${JOB_TO:-}" \
    "$(env_get_tag)" "${SUDO_USER:-$(id -un)}" "$CLI_STARTED"
}

# A version tag as this script ever writes one: digits and dots, or empty
# (= the compose default). Anything else read back from a state file is refused.
valid_tag() { [ -z "$1" ] || printf '%s' "$1" | grep -Eqx '[0-9]+(\.[0-9]+)*'; }
read_tag() { # read_tag <value> <where> — echo it if valid, else die
  valid_tag "$1" || die "refusing a bad version tag '$1' from $2"
  printf '%s' "$1"
}

# Up to 1.2.23 the state files sat in the gateway-writable $RELEASE_DIR. Import
# them once: values validated, symlinks skipped, written fresh into $STATE_DIR.
# Read at most <bytes> of a file the gateway may control, giving up after
# <seconds>: a FIFO swapped in after the -f check would otherwise block root
# forever, and /dev/zero behind a symlink would never end.
read_untrusted() { # <path> <bytes> <seconds> <dest>
  timeout "$3" head -c "$2" -- "$1" > "$4" 2>/dev/null
}

migrate_state() {
  local old="$RELEASE_DIR/installed.json" v p copy
  copy="$(mktemp "$STATE_DIR/.import.XXXXXX")"
  if [ ! -e "$INSTALLED" ] && [ -f "$old" ] && [ ! -L "$old" ] && read_untrusted "$old" 4096 5 "$copy"; then
    v="$(json_str "$copy" installed_version)"; p="$(json_str "$copy" previous)"
    if valid_tag "$v" && valid_tag "$p"; then
      write_json "$INSTALLED" "installed_version=$v" "previous=$p" "installed_at=$(json_str "$copy" installed_at | tr -cd '0-9TZ:-')"
      log "imported $old into $STATE_DIR"
    else
      log "WARNING: ignoring $old (bad version values)"
    fi
  fi
  old="$RELEASE_DIR/rollback.env"
  if [ ! -e "$ROLLBACK_ENV" ] && [ -f "$old" ] && [ ! -L "$old" ] && read_untrusted "$old" 4096 5 "$copy"; then
    v="$(sed -n "s/^$TAG_VAR=\(.*\)$/\1/p" "$copy" | tail -1)"
    if valid_tag "$v"; then printf '%s=%s\n' "$TAG_VAR" "$v" > "$ROLLBACK_ENV"
    else log "WARNING: ignoring $old (bad version value)"; fi
  fi
  rm -f "$copy"
  return 0
}

# --- .env tag helpers: upsert a single key, reboot-safe --------------------
env_get_tag() {
  [ -f "$ENV_FILE" ] || { echo ""; return; }
  sed -n "s/^$TAG_VAR=\(.*\)$/\1/p" "$ENV_FILE" | tail -1
}
env_set_tag() { # env_set_tag <tag>
  valid_tag "$1" || die "refusing to write a bad version tag '$1' to $ENV_FILE"
  touch "$ENV_FILE"
  if grep -q "^$TAG_VAR=" "$ENV_FILE"; then
    # Replace the one line. awk takes the value as data (no sed expression to
    # break out of). Write in place (not mv): this runs under sudo, and a mv
    # would leave .env root-owned with the operator's `docker compose` unable
    # to read it.
    #
    # .env holds the customer's credentials, so a failed rewrite must never reach
    # it: check the new copy is complete before writing over the old one, and keep
    # a copy in root's state dir in case the in-place write itself fails.
    local tmp; tmp="$(mktemp)" || die "cannot create a temp file to rewrite $ENV_FILE"
    if ! awk -v k="$TAG_VAR" -v v="$1" 'index($0, k "=") == 1 { print k "=" v; next } { print }' \
         "$ENV_FILE" > "$tmp" \
       || ! grep -qx "$TAG_VAR=$1" "$tmp" \
       || [ "$(wc -l < "$tmp")" -lt "$(wc -l < "$ENV_FILE")" ]; then
      rm -f "$tmp"; die "could not rewrite $ENV_FILE (disk full?); it was left unchanged"
    fi
    mkdir -p "$STATE_DIR" && cp -p "$ENV_FILE" "$STATE_DIR/env.bak" \
      || { rm -f "$tmp"; die "could not back up $ENV_FILE before rewriting it; it was left unchanged"; }
    cat "$tmp" > "$ENV_FILE" \
      || die "writing $ENV_FILE failed; restore it from $STATE_DIR/env.bak (new content: $tmp)"
    rm -f "$tmp"
  else
    printf '%s=%s\n' "$TAG_VAR" "$1" >> "$ENV_FILE" || die "could not append to $ENV_FILE"
  fi
}

# COMPOSE_FILE follows docker's own convention: several files joined with ':'
# (an overlay on top of docker-compose.prod.yml, e.g. bundled ES for a demo).
# A single -f "$COMPOSE_FILE" would hand compose the literal "a.yml:b.yml".
compose_files() {
  local IFS=':' f
  for f in $COMPOSE_FILE; do printf -- '-f\n%s\n' "$f"; done
}
compose_cmd() {
  local -a args=()
  while IFS= read -r line; do args+=("$line"); done < <(compose_files)
  $COMPOSE "${args[@]}" --env-file "$ENV_FILE" "$@"
}

compose_up() { compose_cmd up -d "$SERVICE"; }

container_healthy() {
  # The gateway image declares a HEALTHCHECK, so docker already knows. This
  # needs no published port, which is what makes it the right default here.
  local st
  st="$(compose_cmd ps -q "$SERVICE" 2>/dev/null \
        | head -1 | xargs -r $DOCKER inspect --format '{{.State.Health.Status}}' 2>/dev/null)"
  if [ -z "$st" ]; then
    # No healthcheck defined (older image): fall back to "running".
    st="$(compose_cmd ps -q "$SERVICE" 2>/dev/null \
          | head -1 | xargs -r $DOCKER inspect --format '{{.State.Status}}' 2>/dev/null)"
    [ "$st" = "running" ] && return 0 || return 1
  fi
  [ "$st" = "healthy" ] && return 0 || return 1
}

running_image() {
  compose_cmd ps -q "$SERVICE" 2>/dev/null \
    | head -1 | xargs -r $DOCKER inspect --format '{{.Config.Image}}' 2>/dev/null
}

health_ok() {
  # HEALTH_STREAK consecutive successes, HEALTH_INTERVAL apart, within
  # HEALTH_TIMEOUT. Probes the container's own health unless HEALTH_URL is set.
  # With EXPECT_IMAGE set, a probe only counts while the running container is
  # that image: a healthy OLD container (compose kept it, the recreate never
  # happened) used to pass the gate and be recorded as the new release.
  local deadline=$((SECONDS + HEALTH_TIMEOUT)) streak=0 code
  while [ "$SECONDS" -le "$deadline" ]; do
    if [ -z "$HEALTH_URL" ]; then
      code=$(container_healthy && echo 200 || echo 000)
    else
      code="$($CURL -fsS -o /dev/null -w '%{http_code}' "$HEALTH_URL" 2>/dev/null || echo 000)"
    fi
    if [ "$code" = "200" ] && [ -n "$EXPECT_IMAGE" ] && [ "$(running_image)" != "$EXPECT_IMAGE" ]; then
      code=000
    fi
    if [ "$code" = "200" ]; then
      streak=$((streak + 1))
      [ "$streak" -ge "$HEALTH_STREAK" ] && return 0
    else
      streak=0
    fi
    sleep "$HEALTH_INTERVAL"
  done
  return 1
}

now_iso() { date -u +%Y-%m-%dT%H:%M:%SZ; }

ver_gt() { # ver_gt <a> <b> — true if a > b, compared numerically per dot part (1.2.10 > 1.2.9)
  awk -v a="$1" -v b="$2" 'BEGIN {
    n = split(a, x, "."); m = split(b, y, "."); if (m > n) n = m
    for (i = 1; i <= n; i++) { if (x[i] + 0 > y[i] + 0) exit 0; if (x[i] + 0 < y[i] + 0) exit 1 }
    exit 1 }'
}

write_json() { # write_json <file> <k=v>...  (values are quoted strings)
  local f="$1"; shift
  { printf '{'; local first=1 kv
    for kv in "$@"; do
      [ "$first" = 1 ] || printf ','
      first=0
      printf '"%s":"%s"' "${kv%%=*}" "${kv#*=}"
    done
    printf '}\n'
  } > "$f"
}

verify_staged() { # sets VERSION, MIN_UP and BUNDLE (a private, verified copy)
  local tok="$STAGING/manifest.token" payload_b64 sig_b64 payload sha actual
  [ -f "$tok" ] || die "no signed manifest in $STAGING. Download the update again \
from the settings page (gateways before 1.2.12 did not keep it)."
  command -v openssl >/dev/null || die "openssl is required to verify the release"
  WORK="$(mktemp -d "${TMPDIR:-/var/tmp}/rst-update.XXXXXX")"
  if [ -n "$RELEASE_PUBKEY" ]; then cp "$RELEASE_PUBKEY" "$WORK/pub.pem"
  else printf '%s\n' "$EMBEDDED_PUBKEY" > "$WORK/pub.pem"; fi

  # Read the token once, size- and time-bounded (the gateway owns the path);
  # every later step uses this copy.
  read_untrusted "$tok" 65536 10 "$WORK/token" || die "could not read the staged manifest; download the update again"
  IFS=. read -r payload_b64 sig_b64 _ < <(tr -d '\r\n' < "$WORK/token"; echo)
  [ -n "$payload_b64" ] && [ -n "$sig_b64" ] || die "staged manifest is malformed"
  printf '%s' "$payload_b64" > "$WORK/payload"
  printf '%s' "$sig_b64" | base64 -d > "$WORK/sig" 2>/dev/null || die "staged manifest is malformed"
  openssl dgst -sha256 -sigopt rsa_padding_mode:pss -sigopt rsa_pss_saltlen:-2 \
    -verify "$WORK/pub.pem" -signature "$WORK/sig" "$WORK/payload" >/dev/null 2>&1 \
    || die "release signature check FAILED: the staged files were not signed by Reallysec. Nothing was installed."
  payload="$(base64 -d < "$WORK/payload")" || die "staged manifest is malformed"

  printf '%s' "$payload" | grep -q "\"app_id\":\"$APP_ID\"" || die "staged manifest is for another product"
  VERSION="$(printf '%s' "$payload" | sed -n 's/.*"release_version":"\([^"]*\)".*/\1/p')"
  printf '%s' "$VERSION" | grep -Eq '^[0-9]+(\.[0-9]+)*$' || die "staged manifest has a bad version: '$VERSION'"
  MIN_UP="$(printf '%s' "$payload" | sed -n 's/.*"min_updater_version":\([0-9][0-9]*\).*/\1/p')"
  MIN_UP="${MIN_UP:-0}"
  local entry size
  entry="$(printf '%s' "$payload" | grep -o '{[^{}]*"kind":"bundle"[^{}]*}' | head -1)"
  sha="$(printf '%s' "$entry" | sed -n 's/.*"sha256":"\([0-9a-f]\{64\}\)".*/\1/p')"
  size="$(printf '%s' "$entry" | sed -n 's/.*"size":\([0-9][0-9]*\).*/\1/p')"
  [ -n "$sha" ] || die "staged manifest lists no delivery bundle"
  [ -n "$size" ] || die "staged manifest gives no size for the delivery bundle"
  [ -f "$STAGING/$sha" ] || die "the delivery bundle is not in $STAGING; download the update again"

  # Hash a copy we own: the gateway could swap the staged file between our
  # check and our read. The copy stops at the signed size and gives up after
  # 10 minutes, so a FIFO or a link to /dev/zero swapped in can't hang root or
  # fill the disk; anything that isn't the release then fails the hash below.
  BUNDLE="$WORK/bundle.tar.gz"
  # One byte past the signed size, so a longer file is caught by the length check.
  read_untrusted "$STAGING/$sha" "$((size + 1))" "${BUNDLE_READ_TIMEOUT:-600}" "$BUNDLE" \
    || die "could not read the staged delivery bundle; download the update again"
  [ "$(wc -c < "$BUNDLE" | tr -d ' ')" = "$size" ] \
    || die "delivery bundle size mismatch: the staged file is not the signed release. Nothing was installed."
  actual="$(sha256sum "$BUNDLE" | cut -d' ' -f1)"
  [ "$actual" = "$sha" ] || die "delivery bundle sha256 mismatch: the staged file is not the signed release. Nothing was installed."
}

# --- stack files: from the verified bundle only ----------------------------
sync_stack_files() { # <version> — replace changed vendor files, keep <f>.bak
  local f cur new
  mkdir -p "$WORK/stack"
  # A .bak left by an older update is two versions back: neither a rollback nor
  # a failed write below may put it back over a file this update leaves alone.
  for f in $STACK_FILES; do rm -f "$STACK_DIR/$f.bak"; done
  for f in $STACK_FILES; do
    new="$WORK/stack/$f"
    tar -xzOf "$BUNDLE" "RST-AI-Copilot-for-Elastic-$1/$f" > "$new" 2>/dev/null || continue
    cur="$STACK_DIR/$f"
    if [ -f "$cur" ] && cmp -s "$cur" "$new"; then continue; fi
    if [ -f "$cur" ] && ! cp -p "$cur" "$cur.bak"; then
      restore_stack_files; die "could not back up $f (disk full?); nothing was switched"
    fi
    # cat > keeps the file's owner (this runs under sudo; see env_set_tag).
    if ! cat "$new" > "$cur"; then
      restore_stack_files; die "could not write $f (disk full?); the previous stack files were put back"
    fi
    log "updated $f from the $1 bundle (previous copy kept as $f.bak)"
    STACK_CHANGED=1
    case "$f" in Caddyfile*) CADDY_CHANGED=1 ;; esac
  done
}
# This script, for the NEXT run. Without it a host keeps the updater it was
# installed with forever (1.2.14's caddy fix never reached the demo box).
SELF="${RST_UPDATE_SELF:-$(readlink -f "$0" 2>/dev/null || echo "$0")}"
update_self() { # <version> — replace this script with the verified bundle's copy
  local new="$WORK/rst-update.sh"
  [ -f "$SELF" ] || return 0
  tar -xzOf "$BUNDLE" "RST-AI-Copilot-for-Elastic-$1/deploy/rst-update.sh" > "$new" 2>/dev/null \
    && [ -s "$new" ] || return 0
  cmp -s "$SELF" "$new" && return 0
  # Rename, never rewrite in place: bash is still reading this file by offset,
  # and a new inode leaves that read untouched.
  if cp "$new" "$SELF.new" && chmod --reference="$SELF" "$SELF.new" \
     && { chown --reference="$SELF" "$SELF.new" 2>/dev/null || true; } \
     && mv -f "$SELF.new" "$SELF"; then
    log "updated rst-update.sh from the $1 bundle (takes effect on the next run)"
  else
    rm -f "$SELF.new"
    log "WARNING: could not update rst-update.sh; copy deploy/rst-update.sh from the $1 bundle by hand"
  fi
}
restore_stack_files() { # put back what sync_stack_files replaced
  local f
  for f in $STACK_FILES; do
    [ -f "$STACK_DIR/$f.bak" ] || continue
    cat "$STACK_DIR/$f.bak" > "$STACK_DIR/$f" \
      || log "WARNING: could not restore $f; copy $f.bak over it by hand"
  done
  return 0
}

# --- pre-update backup of the bundled user database ------------------------
# Accounts are the one piece of state a deployment can't shrug off (see the
# userdb service in docker-compose.prod.yml). Schema changes so far are additive,
# so a rolled-back gateway runs fine on the newer schema and the dump is NOT
# restored automatically — restoring would also drop accounts changed since. It
# is there for the operator (pg_restore --clean) if a release ever goes wrong.
# A customer-run Postgres (RST_USER_DB_URL pointing elsewhere) is theirs to back up.
BACKUP_FILE=""
backup_userdb() { # <from> <to>
  local cid f
  # `|| true`: under pipefail a compose that has no userdb service (an older or
  # customised compose file) would otherwise end the whole update here.
  cid="$(compose_cmd ps -q userdb 2>/dev/null | head -1 || true)"
  if [ -z "$cid" ]; then
    log "no bundled user database running; nothing to back up"
    return 0
  fi
  mkdir -p "$BACKUP_DIR" && chmod 700 "$BACKUP_DIR"
  f="$BACKUP_DIR/userdb-${1:-none}-to-$2-$(date -u +%Y%m%dT%H%M%SZ).dump"
  # The container's own POSTGRES_USER/DB over its local socket: no password on a
  # command line, none stored here.
  if $DOCKER exec "$cid" sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > "$f.part" \
     && mv -f "$f.part" "$f"; then
    chmod 600 "$f"
    BACKUP_FILE="$f"
    log "backed up the user database to $f"
    # Keep the newest BACKUP_KEEP; the names sort by time within a version pair,
    # so order by mtime instead.
    ls -1t "$BACKUP_DIR"/userdb-*.dump 2>/dev/null | tail -n +"$((BACKUP_KEEP + 1))" | xargs -r rm -f || true
  else
    rm -f "$f.part"
    die "user database backup failed; nothing was changed"
  fi
}

# ---------------------------------------------------------------------------
do_install() {
  lock
  step verify
  verify_staged
  local version="$VERSION"
  JOB_TO="$version"
  # A one-click request names the version the admin saw. If the staging area
  # holds something else by now, install nothing rather than a surprise.
  if [ -n "${JOB_VERSION:-}" ] && [ "$JOB_VERSION" != "$version" ]; then
    die "the staged release is $version, not the requested $JOB_VERSION. Download the update again."
  fi

  # Only ever move forward: a leftover staged release (already installed, or
  # older than what runs now) must not be installed — that was a silent
  # downgrade to 1.2.6 on the demo box. --rollback is the way back.
  local running; running="$(read_tag "$(env_get_tag)" "$ENV_FILE")"
  if [ -z "$running" ] && [ -f "$INSTALLED" ]; then
    running="$(read_tag "$(json_str "$INSTALLED" installed_version)" "$INSTALLED")"
  fi
  if [ -n "$running" ] && ! ver_gt "$version" "$running"; then
    die "the staged release is $version, which is not newer than the running $running. Download the update from the settings page first (use --rollback to go back a version)."
  fi
  if [ "$MIN_UP" -gt "$UPDATER_VERSION" ]; then
    die "staged release $version needs updater >= $MIN_UP (this host has $UPDATER_VERSION). Copy deploy/rst-update.sh from the $version delivery bundle and re-run."
  fi

  begin_cli_record install
  JOB_FROM="$running"
  if [ -n "$HIST_ID" ]; then
    tar -xzOf "$BUNDLE" "RST-AI-Copilot-for-Elastic-$version/docs/RELEASE-NOTES.md" > "$WORK/notes.md" 2>/dev/null || true
    save_notes "$WORK/notes.md"
  fi

  # docker load straight from the verified bundle — failure here leaves
  # current/compose untouched (§10).
  step load
  log "loading image for release $version ..."
  tar -xzOf "$BUNDLE" "RST-AI-Copilot-for-Elastic-$version/RST-AI-Copilot-for-Elastic-images-$version.tar"     | $DOCKER load >/dev/null || die "docker load failed; current install untouched"

  # Record the tag we are replacing so --rollback and the failure path can
  # both restore it. Empty => first install (fall back to the compose default).
  local prev_tag; prev_tag="$(env_get_tag)"
  JOB_FROM="${prev_tag:-$running}"
  step backup
  backup_userdb "$prev_tag" "$version"
  printf '%s=%s\n' "$TAG_VAR" "$prev_tag" > "$ROLLBACK_ENV"

  step switch
  sync_stack_files "$version"
  log "switching $SERVICE to $version and restarting ..."
  env_set_tag "$version"
  if ! compose_up; then
    # Same revert as a failed health check. Dying here used to leave the new
    # tag and the new stack files in place, and a later --rollback took that
    # for a manual upgrade and left the .bak copies where they were.
    log "compose up FAILED; reverting to '${prev_tag:-<compose default>}'"
    mark_rolled_back
    env_set_tag "$prev_tag"
    restore_stack_files
    compose_up || log "WARNING: compose up of the previous version also failed — manual intervention needed"
    write_json "$FAILED" \
      "attempted_version=$version" "reverted_to=$prev_tag" "failed_at=$(now_iso)"
    die "compose up failed for release $version; reverted (see $FAILED)"
  fi

  step health
  EXPECT_IMAGE="$IMAGE_REPO:$version"
  if health_ok; then
    EXPECT_IMAGE=""
    log "health check passed; release $version is live"
    write_json "$INSTALLED" \
      "installed_version=$version" "previous=$prev_tag" "installed_at=$(now_iso)"
    rm -f "$FAILED"
    if [ "$STACK_CHANGED" = 1 ]; then
      # A changed Caddyfile is a bind-mounted file, invisible to compose's
      # config hash, so caddy needs --force-recreate; doing it first means the
      # plain `up -d` after it finds caddy current and leaves it alone (one
      # restart, not two). `up -d` then applies compose changes to the rest.
      log "applying the updated stack files to the other services ..."
      { [ "$CADDY_CHANGED" = 0 ] || compose_cmd up -d --no-deps --force-recreate caddy; } \
        && compose_cmd up -d \
        || log "WARNING: the gateway is live, but applying the new stack files failed — run 'docker compose up -d --force-recreate' by hand"
    fi
    update_self "$version"
    log "old image kept (never auto-pruned); use --prune-old to reclaim disk"
    return 0
  fi

  # Health failed → revert the tag, restart the old image, keep the new one
  # + logs for diagnosis, and exit non-zero (§10).
  EXPECT_IMAGE=""
  log "health check FAILED; rolling back to '${prev_tag:-<compose default>}'"
  mark_rolled_back
  env_set_tag "$prev_tag"
  restore_stack_files
  compose_up || log "WARNING: rollback compose up also failed — manual intervention needed"
  write_json "$FAILED" \
    "attempted_version=$version" "reverted_to=$prev_tag" "failed_at=$(now_iso)"
  die "release $version failed health check and was rolled back (see $FAILED)"
}

# The one-click job's outcome: a revert happened (rolled_back), as opposed to a
# failure that changed nothing (failed). Read by run_job after the job exits.
mark_rolled_back() {
  REVERTED=1
  [ -n "$JOB_ID" ] || return 0
  step rollback
  : > "$STATE_DIR/.job-rolled-back"
}

do_rollback() {
  lock
  step rollback
  [ -f "$INSTALLED" ] || die "nothing to roll back ($INSTALLED missing)"
  local prev running inst manual=0
  prev="$(read_tag "$(json_str "$INSTALLED" previous)" "$INSTALLED")"
  running="$(read_tag "$(env_get_tag)" "$ENV_FILE")"
  inst="$(read_tag "$(json_str "$INSTALLED" installed_version)" "$INSTALLED")"
  if [ -n "$running" ] && [ -n "$inst" ] && [ "$running" != "$inst" ]; then
    # The running version came in by hand (deploy.sh), which doesn't update
    # installed.json: one step back is what this script last installed, and
    # its .bak copies are older still, so they stay where they are.
    log "running $running was not installed by rst-update; rolling back to $inst"
    prev="$inst"; manual=1
  fi
  # From the console, only to a version this script recorded: an empty previous
  # means "whatever image the compose file defaults to", which an operator may
  # choose by hand but a button (that a compromised gateway can press) may not.
  if [ -n "$JOB_ID" ] && [ -z "$prev" ]; then
    die "no earlier installed version is recorded to roll back to; use rst-update.sh --rollback on the host if you really mean the compose default"
  fi
  log "rolling back to previous='${prev:-<compose default>}' ..."
  begin_cli_record rollback
  JOB_FROM="${running:-$inst}"; JOB_TO="$prev"
  env_set_tag "$prev"
  [ "$manual" = 1 ] || restore_stack_files
  compose_up || die "compose up failed during rollback"
  step health
  [ -z "$prev" ] || EXPECT_IMAGE="$IMAGE_REPO:$prev"
  if health_ok; then
    write_json "$INSTALLED" \
      "installed_version=$prev" "previous=" "installed_at=$(now_iso)"
    log "rolled back to '${prev:-<compose default>}'"
    return 0
  fi
  die "rollback to '${prev}' did not pass health check; manual intervention needed"
}

do_prune_old() {
  lock
  [ -f "$ROLLBACK_ENV" ] || die "no rollback.env; nothing recorded to prune"
  local old; old="$(read_tag "$(sed -n "s/^$TAG_VAR=\(.*\)$/\1/p" "$ROLLBACK_ENV" | tail -1)" "$ROLLBACK_ENV")"
  [ -n "$old" ] || die "rollback.env has no previous tag (was a first install)"
  [ "$old" != "$(env_get_tag)" ] || die "$old is the running version; not pruning it"
  # Releases up to 1.2.20 were loaded under the pre-rename image name.
  local repo pruned=0
  for repo in "$IMAGE_REPO" rst-elastic-ai-copilot-gateway; do
    $DOCKER image inspect "$repo:$old" >/dev/null 2>&1 || continue
    log "removing old image $repo:$old ..."
    $DOCKER image rm "$repo:$old" || die "docker image rm failed"
    log "pruned $repo:$old"
    pruned=1
  done
  [ "$pruned" = 1 ] || die "no image $IMAGE_REPO:$old (or its pre-rename name) on this host"
}

# ---------------------------------------------------------------------------
# One-click updater: --serve (the systemd daemon) and --install-service.
#
# The spool is the gateway's: anything in it may be hostile — the request a
# symlink to a root-only file, a directory, a FIFO, or the spool itself swapped
# for a symlink. Root never creates, chowns or chmods it (the gateway does), and
# takes a request by renaming the WHOLE spool into its own state dir in one step:
# rename moves the directory entry (a symlink swapped in after the check moves as
# a link, never its target), and after it the gateway can no longer touch what
# root reads. Then: a regular file, at most 4 KiB, three fields with strict
# shapes. Nothing else in it is read; the taken copy is deleted.
take_request() {
  local taken="$STATE_DIR/spool.taken" req body id action version by
  rm -rf -- "$taken"                                  # root's own leftover, if any
  if [ -L "$SPOOL" ]; then rm -f -- "$SPOOL"; return 1; fi   # drops the link only
  [ -e "$SPOOL/request.json" ] || [ -L "$SPOOL/request.json" ] || return 1
  mv -T -- "$SPOOL" "$taken" 2>/dev/null || return 1
  req="$taken/request.json"
  if [ -L "$taken" ] || [ ! -d "$taken" ] || [ -L "$req" ] || [ ! -f "$req" ] \
     || [ "$(wc -c < "$req" | tr -d ' ')" -gt 4096 ]; then
    log "ignoring a request that is not a small regular file"
    rm -rf -- "$taken"; return 1
  fi
  body="$(head -c 4096 -- "$req" | tr -d '\r\n')"; rm -rf -- "$taken"
  id="$(printf '%s' "$body" | sed -n 's/.*"id"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p')"
  action="$(printf '%s' "$body" | sed -n 's/.*"action"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p')"
  version="$(printf '%s' "$body" | sed -n 's/.*"version"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p')"
  by="$(printf '%s' "$body" | sed -n 's/.*"requested_by"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | tr -cd 'A-Za-z0-9@._+-' | cut -c1-120)"
  printf '%s' "$id" | grep -Eqx '[A-Za-z0-9-]{8,64}' || { log "ignoring a request with a bad id"; return 1; }
  case "$action" in
    install) printf '%s' "$version" | grep -Eqx '[0-9]+(\.[0-9]+)*' \
               || { log "ignoring an install request with a bad version"; return 1; } ;;
    rollback) version="" ;;
    *) log "ignoring a request with an unknown action"; return 1 ;;
  esac
  REQ_ID="$id"; REQ_ACTION="$action"; REQ_VERSION="$version"; REQ_BY="$by"
  return 0
}

run_job() { # handles the request take_request accepted
  local rc log_tmp="$PUBLIC_DIR/.job.log.$$" state msg
  export JOB_ID="$REQ_ID" JOB_ACTION="$REQ_ACTION" JOB_VERSION="$REQ_VERSION" JOB_BY="$REQ_BY"
  export JOB_STARTED; JOB_STARTED="$(now_iso)"
  export JOB_FROM; JOB_FROM="$(env_get_tag)"
  # .env may name no version (the compose default); what was installed last does.
  [ -n "$JOB_FROM" ] || JOB_FROM="$(read_tag "$(json_str "$INSTALLED" installed_version 2>/dev/null)" "$INSTALLED" 2>/dev/null || true)"
  export JOB_TO="$REQ_VERSION"
  HIST_ID="$(new_hist_id)"
  rm -f "$STATE_DIR/.job-rolled-back"
  write_status running queued
  log "job $JOB_ID: $JOB_ACTION ${JOB_VERSION:-} (requested by ${JOB_BY:-?})"
  # A subshell: `die` ends the job, not the daemon. NOT as an `if` condition:
  # bash turns errexit off inside a subshell that is part of a condition, and the
  # install leans on set -e (a failed rewrite of .env would carry on and truncate
  # it). Run it as a plain command with errexit on inside, then collect rc.
  set +e
  ( set -e; if [ "$JOB_ACTION" = rollback ]; then do_rollback; else do_install; fi ) 2> "$log_tmp"
  rc=$?
  set -e
  # Keep the job's log for the console (no secrets are logged; the dump path is).
  tail -n 80 "$log_tmp" > "$PUBLIC_DIR/job.log" 2>/dev/null; chmod 644 "$PUBLIC_DIR/job.log" 2>/dev/null
  cat "$log_tmp" >&2; rm -f "$log_tmp"
  if [ "$rc" = 0 ]; then
    state=succeeded; msg=""
  else
    [ -f "$STATE_DIR/.job-rolled-back" ] && state=rolled_back || state=failed
    msg="$(grep 'ERROR:' "$PUBLIC_DIR/job.log" 2>/dev/null | tail -1 | sed 's/^.*ERROR: //' || true)"
  fi
  rm -f "$STATE_DIR/.job-rolled-back"
  # The subshell's step/version variables are gone; the outcome needs the final
  # pair, so re-read what is installed now.
  [ "$state" != succeeded ] || JOB_TO="$(env_get_tag)"
  BACKUP_FILE="$(ls -1t "$BACKUP_DIR"/userdb-*.dump 2>/dev/null | head -1 || true)"
  write_status "$state" done "$msg"
  # A rollback request names no version; what .env has now is where it was heading.
  [ -n "$JOB_TO" ] || JOB_TO="$(env_get_tag)"
  record_history "$state" "$msg" online "$JOB_ACTION" "$JOB_FROM" "$JOB_TO" "$(env_get_tag)" "$JOB_BY" "$JOB_STARTED" "$JOB_ID"
  HIST_ID=""
  log "job $JOB_ID: $state"
  return "$rc"
}

heartbeat_loop() { # proves to the gateway that the daemon is alive
  while :; do
    { now_iso > "$PUBLIC_DIR/.heartbeat.$$" && chmod 644 "$PUBLIC_DIR/.heartbeat.$$" \
        && mv -f "$PUBLIC_DIR/.heartbeat.$$" "$PUBLIC_DIR/heartbeat"; } 2>/dev/null || true
    printf '%s\n' "$UPDATER_VERSION" > "$PUBLIC_DIR/updater_version" 2>/dev/null || true
    sleep 5
  done
}

do_serve() {
  [ "$(id -u)" = 0 ] || [ "${RST_UPDATE_ALLOW_NONROOT:-0}" = 1 ] || die "--serve must run as root (systemd starts it)"
  mkdir -p "$STATE_DIR" "$PUBLIC_DIR"
  chmod 755 "$PUBLIC_DIR"
  # The spool ($RELEASE_DIR/spool) is the gateway's to create; see take_request.
  # A job that was running when the daemon (or the host) stopped never finished:
  # say so instead of showing "running" forever.
  if [ -f "$STATUS" ] && [ "$(json_str "$STATUS" state)" = running ]; then
    JOB_ID="$(json_str "$STATUS" job_id)" JOB_ACTION="$(json_str "$STATUS" action)" \
    JOB_FROM="$(json_str "$STATUS" version_from)" JOB_TO="$(json_str "$STATUS" version_to)" \
    JOB_STARTED="$(json_str "$STATUS" started_at)" \
      write_status interrupted "$(json_str "$STATUS" step)" \
        "the updater stopped during this job; check the version and run rst-update.sh by hand if needed"
    HIST_ID="$(new_hist_id)"
    record_history interrupted "the updater stopped during this job; check the version and run rst-update.sh by hand if needed" \
      online "$(json_str "$STATUS" action)" "$(json_str "$STATUS" version_from)" "$(json_str "$STATUS" version_to)" \
      "$(env_get_tag)" "$(json_str "$STATUS" requested_by)" "$(json_str "$STATUS" started_at)" "$(json_str "$STATUS" job_id)"
    HIST_ID=""
  fi
  heartbeat_loop &
  local hb=$!
  # Expand the pid now: the EXIT trap runs after this function has returned,
  # when `local hb` is gone. Under `set -u` a late '$hb' aborted the trap
  # (exit 1 on every success/stop) and left the heartbeat loop running.
  # shellcheck disable=SC2064
  trap "kill $hb 2>/dev/null || true" EXIT
  # systemctl stop / restart: bash runs this trap only after the foreground job
  # finishes, so a started update runs to its end (health gate or rollback)
  # instead of being cut off half-switched; the loop then exits. KillMode=mixed
  # in the unit sends SIGTERM to this process alone, and SIGKILL to the whole
  # group only if TimeoutStopSec runs out.
  local stop=0
  trap 'stop=1' TERM INT
  log "one-click updater $UPDATER_VERSION watching $SPOOL"
  while :; do
    [ "$stop" = 0 ] || { log "stopping"; return 0; }
    if take_request; then
      if run_job; then
        # Success may have replaced this script (update_self): exit so systemd
        # (Restart=always) starts the new copy.
        [ "$SERVE_ONCE" = 1 ] || log "job succeeded; restarting to pick up the updated script"
        return 0
      fi
      [ "$SERVE_ONCE" = 1 ] && return 1
    elif [ "$SERVE_ONCE" = 1 ]; then
      return 2
    fi
    sleep "$SERVE_POLL"
  done
}

do_install_service() {
  [ "$(id -u)" = 0 ] || die "run with sudo: sudo $0 --install-service"
  command -v systemctl >/dev/null 2>&1 || die "systemd (systemctl) not found; one-click updates need it. Updates still work by running $0 by hand."
  local dir self envf unit
  dir="$(cd "$STACK_DIR" && pwd)"
  self="$(readlink -f "$0")"
  mkdir -p "$STATE_DIR" "$PUBLIC_DIR"; chmod 755 "$PUBLIC_DIR"
  envf="$(cd "$STATE_DIR" && pwd)/updater.env"
  # The daemon inherits this run's settings, so an overlay compose (demo host,
  # bundled ELK) or a custom health URL keeps working under systemd.
  { printf 'COMPOSE_FILE=%s\n' "$COMPOSE_FILE"
    printf 'ENV_FILE=%s\n' "$ENV_FILE"
    printf 'RELEASE_DIR=%s\n' "$RELEASE_DIR"
    [ -z "${COMPOSE_PROFILES:-}" ] || printf 'COMPOSE_PROFILES=%s\n' "$COMPOSE_PROFILES"
    [ -z "$HEALTH_URL" ] || printf 'HEALTH_URL=%s\n' "$HEALTH_URL"
    [ "$HEALTH_TIMEOUT" = 120 ] || printf 'HEALTH_TIMEOUT=%s\n' "$HEALTH_TIMEOUT"
  } > "$envf"
  chmod 600 "$envf"
  # The daemon runs this file as root on every start, so only root may change it.
  chown root:root "$self" 2>/dev/null || true
  chmod 755 "$self"
  if [ "$(stat -c %u "$(dirname "$self")" 2>/dev/null)" != 0 ]; then
    log "WARNING: $(dirname "$self") is not owned by root; whoever can write there can change what the root updater runs. Run: sudo chown root:root $(dirname "$self")"
  fi
  unit="$SYSTEMD_DIR/$UNIT_NAME.service"
  cat > "$unit" <<UNIT
[Unit]
Description=RST AI Copilot for Elastic one-click updater
After=docker.service
Wants=docker.service

[Service]
Type=simple
WorkingDirectory=$dir
EnvironmentFile=$envf
ExecStart=/bin/bash "$self" --serve
Restart=always
RestartSec=5
# A started update runs to the end (docker load + health gate can take minutes):
# SIGTERM reaches only the daemon, which finishes the job before exiting.
TimeoutStopSec=20min
KillMode=mixed

[Install]
WantedBy=multi-user.target
UNIT
  systemctl daemon-reload
  systemctl enable --now "$UNIT_NAME" >/dev/null
  systemctl restart "$UNIT_NAME"
  log "installed and started $UNIT_NAME (one-click updates are on; the settings page shows it within a few seconds)"
  log "remove with: sudo systemctl disable --now $UNIT_NAME && sudo rm $unit"
}

# deploy.sh's half of the history: an upgrade by unpacking a newer bundle, which this
# script didn't run. Best effort, like every record.
do_record() { # <offline|cli> <succeeded|failed> <from> <to> <version now> <started_at> <notes file> [message]
  case "$1" in offline|cli) ;; *) die "bad method: $1" ;; esac
  case "$2" in succeeded|failed) ;; *) die "bad state: $2" ;; esac
  printf '%s' "$6" | grep -Eqx '[0-9TZ:-]{1,32}' || die "bad start time: $6"
  HIST_ID="$(new_hist_id)"
  save_notes "$7"
  record_history "$2" "${8:-}" "$1" install "$3" "$4" "$5" "${SUDO_USER:-$(id -un)}" "$6"
}

case "${1:-install}" in
  install|"")         do_install ;;
  --rollback)         do_rollback ;;
  --prune-old)        do_prune_old ;;
  --serve)            do_serve ;;
  --install-service)  do_install_service ;;
  --record)           shift; [ $# -ge 7 ] || die "--record is for deploy.sh"; do_record "$@" ;;
  -h|--help)          sed -n '4,42p' "$0" ;;
  *)                  die "unknown argument: $1 (try --help)" ;;
esac

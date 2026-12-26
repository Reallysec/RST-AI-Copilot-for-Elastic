#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
# rst-elk-upgrade.sh — upgrade the BUNDLED Elasticsearch + Kibana (profile
# bundled-elk) from 8.x to 9.x. Customers who bring their own ELK don't need it.
#
# ES 9 refuses data written by 8.12, so the upgrade goes through 8.19:
#   backup es data volume -> 8.19 (ES + Kibana migrate) -> no critical
#   deprecations -> 9.x. Any failed step stops the script; nothing is
#   rolled back automatically (once 8.19 has opened the data, 8.12 can't).
#
# Run it from the install directory (where .env and the compose file are):
#   bash deploy/rst-elk-upgrade.sh [--yes]
#
# Config (env, with defaults):
#   COMPOSE_FILE    docker-compose.prod.yml, or docker-compose.sso.yml when
#                   that one's bundled ES is the one running
#   ENV_FILE        .env
#   RST_ELK_VIA     8.19.22   intermediate version
#   RST_ELK_TARGET  9.5.3     final version
#   BACKUP_DIR      ./backup
#
# Offline hosts: the images for both versions must be loaded first. On a
# connected machine:
#   docker pull docker.elastic.co/elasticsearch/elasticsearch:8.19.22 (and kibana,
#   and the same for 9.5.3), docker save them, copy over, docker load.
set -euo pipefail

ENV_FILE="${ENV_FILE:-.env}"
VIA="${RST_ELK_VIA:-8.19.22}"
TARGET="${RST_ELK_TARGET:-9.5.3}"
BACKUP_DIR="${BACKUP_DIR:-./backup}"
ES_REPO=docker.elastic.co/elasticsearch/elasticsearch
KB_REPO=docker.elastic.co/kibana/kibana
YES=0
[ "${1:-}" = "--yes" ] && YES=1
case "${1:-}" in -h|--help) sed -n '4,28p' "$0"; exit 0 ;; esac

log() { echo "[rst-elk-upgrade] $*"; }
die() { echo "[rst-elk-upgrade] ERROR: $*" >&2; exit 1; }

[ -f "$ENV_FILE" ] || die "$ENV_FILE not found — run from the install directory"

dc() { docker compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" --profile bundled-elk "$@"; }

if [ -z "${COMPOSE_FILE:-}" ]; then
  COMPOSE_FILE=docker-compose.prod.yml
  if [ -f docker-compose.sso.yml ] && [ -z "$(dc ps -q elasticsearch 2>/dev/null)" ]; then
    COMPOSE_FILE=docker-compose.sso.yml
  fi
fi
[ -f "$COMPOSE_FILE" ] || die "$COMPOSE_FILE not found"

es_id() { dc ps -q elasticsearch; }
kb_id() { dc ps -q kibana; }

# Blank = the compose default, which is what installs before 1.2.4 run.
CURRENT="$(sed -n 's/^RST_ELK_VERSION=//p' "$ENV_FILE" | tail -1)"
CURRENT="${CURRENT:-8.12.2}"
ORIG="$CURRENT"

case "$CURRENT" in
  9.*) log "bundled ELK is already $CURRENT — nothing to do"; exit 0 ;;
  8.*) ;;
  *)   die "unexpected RST_ELK_VERSION '$CURRENT'" ;;
esac
[ -n "$(es_id)" ] || die "bundled Elasticsearch is not running under $COMPOSE_FILE (start it first: docker compose -f $COMPOSE_FILE --profile bundled-elk up -d)"

HOPS=()
case "$CURRENT" in 8.19.*) ;; *) HOPS+=("$VIA") ;; esac
HOPS+=("$TARGET")

need_image() {
  docker image inspect "$1" >/dev/null 2>&1 && return 0
  log "pulling $1 ..."
  docker pull "$1" >/dev/null || die "image $1 is missing and could not be pulled (offline host: see the header of this script)"
}
for v in "${HOPS[@]}"; do need_image "$ES_REPO:$v"; need_image "$KB_REPO:$v"; done

VOLUME="$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/usr/share/elasticsearch/data"}}{{.Name}}{{end}}{{end}}' "$(es_id)")"
[ -n "$VOLUME" ] || die "cannot find the Elasticsearch data volume"

log "compose file : $COMPOSE_FILE"
log "data volume  : $VOLUME"
log "path         : $CURRENT -> ${HOPS[*]}"
log "Elasticsearch and Kibana are down during the backup and each hop."
if [ "$YES" != 1 ]; then
  read -r -p "continue? [y/N] " ans
  case "$ans" in y|Y|yes) ;; *) die "aborted" ;; esac
fi

set_version() {
  if grep -q '^RST_ELK_VERSION=' "$ENV_FILE"; then
    sed -i "s/^RST_ELK_VERSION=.*/RST_ELK_VERSION=$1/" "$ENV_FILE"
  else
    printf '\nRST_ELK_VERSION=%s\n' "$1" >> "$ENV_FILE"
  fi
}

on_fail() {
  [ $? -ne 0 ] || return 0
  echo >&2
  local now; now="$(sed -n 's/^RST_ELK_VERSION=//p' "$ENV_FILE" | tail -1)"
  echo "[rst-elk-upgrade] stopped at RST_ELK_VERSION=${now:-$ORIG}." >&2
  echo "  Fix the cause and run this script again (it continues from that version)." >&2
  if [ -n "${BACKUP:-}" ]; then
    echo "  To go back to $ORIG instead: stop elasticsearch+kibana, restore $BACKUP into volume $VOLUME" >&2
    echo "  (see docs/DEPLOYMENT.md, bundled ELK upgrade), then set RST_ELK_VERSION=$ORIG." >&2
  fi
}
trap on_fail EXIT

# ── Backup: a cold copy of the data volume, taken with ES stopped ──
mkdir -p "$BACKUP_DIR"
BACKUP="$(cd "$BACKUP_DIR" && pwd)/es_data-$CURRENT-$(date +%Y%m%d%H%M%S).tar.gz"
log "stopping Kibana + Elasticsearch for the backup ..."
dc stop kibana elasticsearch >/dev/null
log "backing up $VOLUME -> $BACKUP ..."
docker run --rm -u 0 --entrypoint tar \
  -v "$VOLUME:/data:ro" -v "$(dirname "$BACKUP"):/backup" \
  "$ES_REPO:$CURRENT" czf "/backup/$(basename "$BACKUP")" -C /data .
log "backup done ($(du -h "$BACKUP" | cut -f1))"

es_get() { docker exec "$(es_id)" curl -fs --noproxy '*' "http://localhost:9200$1"; }

wait_es() {
  local want="$1" i ver=""
  for i in $(seq 1 120); do
    ver="$(es_get / 2>/dev/null | grep -o '"number" *: *"[^"]*"' | head -1 | cut -d'"' -f4 || true)"
    if [ "$ver" = "$want" ] && es_get '/_cluster/health?wait_for_status=yellow&timeout=5s' >/dev/null 2>&1; then
      return 0
    fi
    sleep 5
  done
  die "Elasticsearch did not come up as $want (last seen: ${ver:-none}); check: docker logs $(es_id)"
}

wait_kibana() {
  local i
  for i in $(seq 1 180); do
    # Kibana migrates its saved objects on first start of a new version.
    if docker exec "$(kb_id)" curl -fs --noproxy '*' http://localhost:5601/api/status 2>/dev/null | grep -q '"level":"available"'; then
      return 0
    fi
    sleep 5
  done
  die "Kibana did not become available (saved-object migration?); check: docker logs $(kb_id)"
}

for v in "${HOPS[@]}"; do
  log "starting $v ..."
  set_version "$v"
  dc up -d elasticsearch kibana >/dev/null
  wait_es "$v"
  log "Elasticsearch $v is up; waiting for Kibana ..."
  wait_kibana
  log "Kibana $v is available"

  if [ "$v" != "$TARGET" ]; then
    # Anything critical here (e.g. indices created by 7.x) blocks 9.x from starting.
    deps="$(es_get /_migration/deprecations)"
    if echo "$deps" | grep -q '"level" *: *"critical"'; then
      echo "$deps" >&2
      die "critical deprecations on $v — resolve them (Kibana > Stack Management > Upgrade Assistant), then rerun"
    fi
  fi
done

trap - EXIT
log "done: bundled ELK is $TARGET. Backup of the $ORIG data: $BACKUP"
log "delete the backup once the stack has run fine for a while."

#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
# Tests for rst-update.sh using stub docker/compose/curl (no real containers).
# Releases are real: a delivery bundle signed with a throwaway RSA key, so the
# host-side signature + sha256 checks run for real (needs openssl).
# Covers §15: health-fail rollback, --rollback, updater gate, concurrency lock,
# happy install, version gate, and refusing anything the gateway staged that
# isn't the signed release. Run: bash deploy/test_rst_update.sh
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
SCRIPT="$HERE/rst-update.sh"
PASS=0; FAIL=0
ok()   { echo "PASS: $1"; PASS=$((PASS+1)); }
bad()  { echo "FAIL: $1"; FAIL=$((FAIL+1)); }

KEYS="$(mktemp -d)"
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$KEYS/priv.pem" 2>/dev/null
openssl pkey -in "$KEYS/priv.pem" -pubout -out "$KEYS/pub.pem"
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$KEYS/other.pem" 2>/dev/null

make_env() { # sets up a fresh sandbox, echoes its dir
  local d; d="$(mktemp -d)"
  mkdir -p "$d/bin" "$d/release/staging" "$d/.rst-update"
  # --- stub binaries ---
  cat > "$d/bin/stub_docker" <<EOF
#!/usr/bin/env bash
case "\$1" in
  load) cat > "$d/loaded"; echo "Loaded image: rst-ai-copilot-for-elastic-gateway:test" ;;
  # The default health probe asks docker for the container's health, since the
  # gateway publishes no port. Answer from the same health_state the curl stub
  # uses, so a test can drive either probe path identically.
  # {{.Config.Image}}: the image compose would run from .env's tag, unless the
  # test pins a stale one (wrong_image) to simulate a container never recreated.
  inspect) case "\$*" in
             *Config.Image*) if [ -f "$d/wrong_image" ]; then cat "$d/wrong_image"
                             else echo "rst-ai-copilot-for-elastic-gateway:\$(sed -n 's/^GATEWAY_IMAGE_TAG=//p' "$d/.env" | tail -1)"; fi ;;
             *) [ "\$(cat "$d/health_state" 2>/dev/null)" = "200" ] && echo healthy || echo starting ;;
           esac ;;
  # pg_dump inside the userdb container: write a recognisable dump.
  exec) echo "PGDUMP" ;;
  # image inspect: only the images listed in \$d/images exist; image rm is logged
  image) [ "\$2" = inspect ] && { grep -qx "\$3" "$d/images" 2>/dev/null; exit; }
         echo "\$*" >> "$d/image.calls" ;;
  *) exit 0 ;;
esac
EOF
  cat > "$d/bin/stub_compose" <<EOF
#!/usr/bin/env bash
# \`ps -q\` must yield a container id: the default health probe resolves the
# container through compose and then asks docker for its health.
for a in "\$@"; do [ "\$a" = "ps" ] && {
  # no_userdb: the bundled user database is not running (customer Postgres / single account)
  case " \$* " in *" userdb "*) [ -f "$d/no_userdb" ] && exit 0 ;; esac
  echo "deadbeefcafe"; exit 0; }; done
# record the tag that compose would run with (read from the --env-file)
ef=""; for a in "\$@"; do [ "\$prev" = "--env-file" ] && ef="\$a"; prev="\$a"; done
tag="\$(sed -n 's/^GATEWAY_IMAGE_TAG=//p' "\$ef" 2>/dev/null | tail -1)"
echo "up tag=\${tag:-<default>} args=\$*" >> "$d/compose.calls"
# compose_fail_tag: \`up\` with that tag fails (e.g. the host's compose rejects the new file)
[ -f "$d/compose_fail_tag" ] && [ "\$tag" = "\$(cat "$d/compose_fail_tag")" ] && exit 1
exit 0
EOF
  cat > "$d/bin/stub_curl" <<EOF
#!/usr/bin/env bash
cat "$d/health_state" 2>/dev/null || echo 000
EOF
  chmod +x "$d/bin"/*
  echo "200" > "$d/health_state"
  : > "$d/compose.yml"
  echo "$d"
}

# stage <dir> <version> [min_updater] [signing key] — what the gateway stages:
# the delivery bundle as staging/<sha> plus the signed manifest.token.
stage() {
  local d="$1" v="$2" min="${3:-0}" key="${4:-$KEYS/priv.pem}" w sha size payload sig
  w="$(mktemp -d)"
  mkdir -p "$w/RST-AI-Copilot-for-Elastic-$v"
  echo "image-$v" > "$w/RST-AI-Copilot-for-Elastic-$v/RST-AI-Copilot-for-Elastic-images-$v.tar"
  # The vendor-owned stack files a real bundle carries (Caddyfile.sso left out
  # on purpose: a missing member must be skipped, not fatal).
  echo "compose-$v" > "$w/RST-AI-Copilot-for-Elastic-$v/docker-compose.prod.yml"
  echo "sso-$v" > "$w/RST-AI-Copilot-for-Elastic-$v/docker-compose.sso.yml"
  echo "caddy-$v" > "$w/RST-AI-Copilot-for-Elastic-$v/Caddyfile"
  mkdir -p "$w/RST-AI-Copilot-for-Elastic-$v/deploy"
  echo "updater-$v" > "$w/RST-AI-Copilot-for-Elastic-$v/deploy/rst-update.sh"
  mkdir -p "$w/RST-AI-Copilot-for-Elastic-$v/docs"
  printf '## %s\n\n### New\n- something\n' "$v" > "$w/RST-AI-Copilot-for-Elastic-$v/docs/RELEASE-NOTES.md"
  tar -czf "$w/b.tar.gz" -C "$w" "RST-AI-Copilot-for-Elastic-$v"
  sha="$(sha256sum "$w/b.tar.gz" | cut -d' ' -f1)"
  size="$(wc -c < "$w/b.tar.gz" | tr -d ' ')"
  cp "$w/b.tar.gz" "$d/release/staging/$sha"
  payload="$(printf '{"app_id":"rst_elastic_ai_copilot","artifacts":[{"kind":"bundle","sha256":"%s","size":%s}],"min_updater_version":%s,"release_notes":%s,"release_version":"%s"}' \
    "$sha" "$size" "$min" "${RELEASE_NOTES_JSON:-[]}" "$v" | base64 | tr -d '\n')"
  sig="$(printf '%s' "$payload" | openssl dgst -sha256 -sigopt rsa_padding_mode:pss \
    -sigopt rsa_pss_saltlen:-1 -sign "$key" | base64 | tr -d '\n')"
  printf '%s.%s\n' "$payload" "$sig" > "$d/release/staging/manifest.token"
  echo "$sha"
}

run() { # run <dir> [args...] ; exports config + returns exit code
  local d="$1"; shift
  DOCKER="$d/bin/stub_docker" COMPOSE="$d/bin/stub_compose" CURL="$d/bin/stub_curl" \
  RELEASE_DIR="$d/release" ENV_FILE="$d/.env" COMPOSE_FILE="$d/compose.yml" \
  RELEASE_PUBKEY="$KEYS/pub.pem" TMPDIR="$d" RST_UPDATE_SELF="$d/rst-update.sh" \
  HEALTH_INTERVAL=0 HEALTH_TIMEOUT=2 HEALTH_STREAK=2 UPDATER_VERSION=1 \
  bash "$SCRIPT" "$@"
}

# refused <dir> <name> — exited non-zero with nothing loaded or restarted
refused() {
  [ ! -f "$1/compose.calls" ] && [ ! -f "$1/loaded" ] && grep -q 'GATEWAY_IMAGE_TAG=1.1.0' "$1/.env" \
    && ok "$2" || bad "$2: side effects leaked"
}

# --- 1. happy install ------------------------------------------------------
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
stage "$d" 1.2.0 >/dev/null
if run "$d" >/dev/null 2>&1; then
  grep -q 'GATEWAY_IMAGE_TAG=1.2.0' "$d/.env" && grep -q '"installed_version":"1.2.0"' "$d/.rst-update/installed.json" \
    && grep -q 'image-1.2.0' "$d/loaded" \
    && ok "happy install: image from the bundle, tag switched, installed.json" || bad "happy install: state wrong"
else
  bad "happy install: exited non-zero"
fi

# --- 2. health failure rolls back ------------------------------------------
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
stage "$d" 1.2.0 >/dev/null
echo "500" > "$d/health_state"     # never healthy
if run "$d" >/dev/null 2>&1; then
  bad "health fail: should have exited non-zero"
else
  grep -q 'GATEWAY_IMAGE_TAG=1.1.0' "$d/.env" && [ -f "$d/.rst-update/failed.json" ] \
    && tail -1 "$d/compose.calls" | grep -q 'tag=1.1.0' \
    && ok "health fail: reverted tag + failed.json + restarted old" || bad "health fail: rollback state wrong"
fi

# --- 3. --rollback ---------------------------------------------------------
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
stage "$d" 1.2.0 >/dev/null
run "$d" >/dev/null 2>&1   # install 1.2.0 (prev=1.1.0)
if run "$d" --rollback >/dev/null 2>&1; then
  grep -q 'GATEWAY_IMAGE_TAG=1.1.0' "$d/.env" && ok "--rollback: back to previous 1.1.0" || bad "--rollback: tag wrong"
else
  bad "--rollback: exited non-zero"
fi

# --- 4. updater too old refused --------------------------------------------
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
stage "$d" 2.0.0 99 >/dev/null   # needs updater 99
run "$d" >/dev/null 2>&1 && bad "updater gate: should refuse" || refused "$d" "updater gate: refused, nothing touched"

# --- 5. concurrency lock ---------------------------------------------------
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
stage "$d" 1.2.0 >/dev/null
mkdir -p "$d/.rst-update/.lock"    # simulate another instance holding the lock
run "$d" >/dev/null 2>&1 && bad "lock: second instance should abort" || ok "lock: second instance blocked by held lock"

# --- 6. what a compromised gateway could stage is refused -------------------
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
stage "$d" 1.2.0 0 "$KEYS/other.pem" >/dev/null       # signed by someone else
out="$(run "$d" 2>&1)" && bad "forged manifest: should refuse" || {
  grep -q 'signature check FAILED' <<<"$out" && refused "$d" "forged manifest: refused" || bad "forged manifest: wrong error"; }

d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
sha="$(stage "$d" 1.2.0)"; echo "evil" >> "$d/release/staging/$sha"   # bundle swapped
out="$(run "$d" 2>&1)" && bad "tampered bundle: should refuse" || {
  grep -Eq 'sha256 mismatch|size mismatch' <<<"$out" && refused "$d" "tampered bundle: refused" || bad "tampered bundle: wrong error"; }

d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
stage "$d" 1.2.0 >/dev/null; rm "$d/release/staging/manifest.token"
run "$d" >/dev/null 2>&1 && bad "no manifest: should refuse" || refused "$d" "no signed manifest: refused"

d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
stage "$d" "1.2.0|e" >/dev/null                     # signed, but not a version
run "$d" >/dev/null 2>&1 && bad "bad version: should refuse" || refused "$d" "bad version string: refused"

# --- 7. staged release not newer than running is refused -------------------
for staged in 1.2.6 1.2.9; do
  d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.2.9\n' > "$d/.env"
  stage "$d" "$staged" >/dev/null
  if out="$(run "$d" 2>&1)"; then
    bad "version gate: staged $staged on 1.2.9 should be refused"
  else
    [ ! -f "$d/compose.calls" ] && grep -q 'GATEWAY_IMAGE_TAG=1.2.9' "$d/.env" \
      && grep -q "staged release is $staged, which is not newer than the running 1.2.9" <<<"$out" \
      && ok "version gate: staged $staged on 1.2.9 refused, nothing touched" \
      || bad "version gate: staged $staged side effects / message wrong"
  fi
done

# --- 8. 1.2.9 -> 1.2.10 installs (numeric, not string, comparison) ---------
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.2.9\n' > "$d/.env"
stage "$d" 1.2.10 >/dev/null
if run "$d" >/dev/null 2>&1 && grep -q 'GATEWAY_IMAGE_TAG=1.2.10' "$d/.env"; then
  ok "version gate: 1.2.9 -> 1.2.10 installs"
else
  bad "version gate: 1.2.9 -> 1.2.10 should install"
fi

# --- 9. no tag in .env: running version comes from installed.json ----------
d="$(make_env)"; : > "$d/.env"
echo '{"installed_version":"1.2.9","previous":"1.2.8"}' > "$d/release/installed.json"
stage "$d" 1.2.6 >/dev/null
if run "$d" >/dev/null 2>&1; then
  bad "version gate: installed.json fallback should refuse 1.2.6"
else
  [ ! -f "$d/compose.calls" ] && ok "version gate: falls back to installed.json" \
    || bad "version gate: installed.json fallback side effects"
fi

# --- 10. stack files come from the verified bundle; .bak + rollback --------
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
echo "compose-1.1.0" > "$d/docker-compose.prod.yml"; echo "caddy-1.1.0" > "$d/Caddyfile"
stage "$d" 1.2.0 >/dev/null
if run "$d" >/dev/null 2>&1; then
  [ "$(cat "$d/docker-compose.prod.yml")" = "compose-1.2.0" ] && [ "$(cat "$d/Caddyfile")" = "caddy-1.2.0" ] \
    && [ "$(cat "$d/docker-compose.prod.yml.bak")" = "compose-1.1.0" ] \
    && [ "$(cat "$d/docker-compose.sso.yml")" = "sso-1.2.0" ] && [ ! -f "$d/Caddyfile.sso" ] \
    && ok "stack sync: compose + Caddyfile replaced from the bundle, old copy kept as .bak" \
    || bad "stack sync: files wrong"
  [ "$(grep -c 'force-recreate caddy' "$d/compose.calls")" = 1 ] \
    && ok "stack sync: changed Caddyfile restarts caddy exactly once" \
    || bad "stack sync: caddy force-recreated $(grep -c 'force-recreate caddy' "$d/compose.calls") times"
  run "$d" --rollback >/dev/null 2>&1 \
    && [ "$(cat "$d/docker-compose.prod.yml")" = "compose-1.1.0" ] && [ "$(cat "$d/Caddyfile")" = "caddy-1.1.0" ] \
    && ok "stack sync: --rollback restores the .bak copies" || bad "stack sync: --rollback left new files"
else
  bad "stack sync: install exited non-zero"
fi

d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
echo "compose-1.1.0" > "$d/docker-compose.prod.yml"
stage "$d" 1.2.0 >/dev/null; echo "500" > "$d/health_state"
run "$d" >/dev/null 2>&1 && bad "stack sync: health fail should exit non-zero" || {
  [ "$(cat "$d/docker-compose.prod.yml")" = "compose-1.1.0" ] \
    && ok "stack sync: health failure puts the old compose back" || bad "stack sync: health failure kept the new compose"; }

d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
echo "compose-1.2.0" > "$d/docker-compose.prod.yml"   # already identical
echo "caddy-1.2.0" > "$d/Caddyfile"                    # already identical
echo "caddy-0.9" > "$d/Caddyfile.bak"                  # stale, from an older update
stage "$d" 1.2.0 >/dev/null
run "$d" >/dev/null 2>&1 && [ ! -f "$d/docker-compose.prod.yml.bak" ] \
  && ok "stack sync: identical file is left alone (no .bak)" || bad "stack sync: identical file was rewritten"
grep -q 'force-recreate' "$d/compose.calls" \
  && bad "stack sync: caddy recreated though no Caddyfile changed" \
  || ok "stack sync: unchanged Caddyfile leaves caddy alone"
run "$d" --rollback >/dev/null 2>&1
[ "$(cat "$d/Caddyfile")" = "caddy-1.2.0" ] \
  && ok "stack sync: a stale .bak from an older update is not restored" \
  || bad "stack sync: rollback restored a stale .bak ($(cat "$d/Caddyfile"))"

# --- 11. the updater replaces itself from the verified bundle ---------------
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
echo "updater-1.1.0" > "$d/rst-update.sh"; chmod 750 "$d/rst-update.sh"
mode="$(stat -c %a "$d/rst-update.sh")"   # 750 on Linux; Windows checkouts can't hold it
stage "$d" 1.2.0 >/dev/null
run "$d" >/dev/null 2>&1 && [ "$(cat "$d/rst-update.sh")" = "updater-1.2.0" ] \
  && [ "$(stat -c %a "$d/rst-update.sh")" = "$mode" ] && [ ! -e "$d/rst-update.sh.new" ] \
  && ok "self-update: host copy replaced from the bundle, mode kept" \
  || bad "self-update: host copy is '$(cat "$d/rst-update.sh")'"

# The real case: the running script is the one replaced. It must finish its
# own run (bash keeps reading the old inode) and leave the new copy behind.
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
cp "$SCRIPT" "$d/rst-update.sh"
stage "$d" 1.2.0 >/dev/null
out="$(SCRIPT="$d/rst-update.sh" run "$d" 2>&1)" \
  && grep -q 'old image kept' <<<"$out" && [ "$(cat "$d/rst-update.sh")" = "updater-1.2.0" ] \
  && ok "self-update: the running script finishes its run after replacing itself" \
  || bad "self-update: run broke after replacing itself: $(tail -2 <<<"$out")"

d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
echo "updater-1.1.0" > "$d/rst-update.sh"
stage "$d" 1.2.0 >/dev/null; echo "500" > "$d/health_state"
run "$d" >/dev/null 2>&1; [ "$(cat "$d/rst-update.sh")" = "updater-1.1.0" ] \
  && ok "self-update: a failed install keeps the old updater" \
  || bad "self-update: failed install replaced the updater"

# --- 12. manual deploy.sh upgrade, then --rollback / --prune-old ----------
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0
' > "$d/.env"
echo "compose-1.1.0" > "$d/docker-compose.prod.yml"
stage "$d" 1.2.0 >/dev/null; run "$d" >/dev/null 2>&1          # online: 1.1.0 -> 1.2.0
printf 'GATEWAY_IMAGE_TAG=1.3.0
' > "$d/.env"                  # by hand: deploy.sh 1.3.0
echo "compose-1.3.0" > "$d/docker-compose.prod.yml"
run "$d" --rollback >/dev/null 2>&1 && grep -q 'GATEWAY_IMAGE_TAG=1.2.0' "$d/.env"   && [ "$(cat "$d/docker-compose.prod.yml")" = "compose-1.3.0" ]   && ok "manual upgrade: --rollback goes one step back (1.2.0), stale .bak left alone"   || bad "manual upgrade: --rollback went to $(sed -n 's/^GATEWAY_IMAGE_TAG=//p' "$d/.env")"

d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.2.21
' > "$d/.env"
printf 'GATEWAY_IMAGE_TAG=1.2.20
' > "$d/.rst-update/rollback.env"
echo "rst-elastic-ai-copilot-gateway:1.2.20" > "$d/images"
run "$d" --prune-old >/dev/null 2>&1 && grep -qx 'image rm rst-elastic-ai-copilot-gateway:1.2.20' "$d/image.calls"   && ok "--prune-old: removes an image still under the pre-rename name" || bad "--prune-old: old-name image not removed"
: > "$d/images"
run "$d" --prune-old >/dev/null 2>&1 && bad "--prune-old: should fail when no image exists"   || ok "--prune-old: fails clearly when neither name exists"
printf 'GATEWAY_IMAGE_TAG=1.2.21
' > "$d/.rst-update/rollback.env"
echo "rst-ai-copilot-for-elastic-gateway:1.2.21" > "$d/images"; rm -f "$d/image.calls"
run "$d" --prune-old >/dev/null 2>&1 || [ -f "$d/image.calls" ]   && bad "--prune-old: removed the running version" || ok "--prune-old: never removes the running version"

# --- 12. state the gateway can write is never trusted (audit 2026-11-06) ----
# ./release is the gateway's, so its old state files are attacker input.
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.2.0\n' > "$d/.env"
# GNU sed's `e` flag runs the substituted line as a shell command.
printf '{"installed_version":"1.2.0","previous":"x;touch %s/pwned|e;#"}\n' "$d" > "$d/release/installed.json"
rmdir "$d/.rst-update"
run "$d" --rollback >/dev/null 2>&1
[ ! -e "$d/pwned" ] && grep -q 'GATEWAY_IMAGE_TAG=1.2.0' "$d/.env" && [ ! -f "$d/compose.calls" ] \
  && ok "legacy installed.json with a shell payload: not imported, no command run, .env intact" \
  || bad "legacy installed.json payload: pwned=$([ -e "$d/pwned" ] && echo yes || echo no) .env=$(cat "$d/.env")"

d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.2.0\n' > "$d/.env"
printf '{"installed_version":"1.2.0","previous":"1.1.0;evil"}\n' > "$d/.rst-update/installed.json"
run "$d" --rollback >/dev/null 2>&1 && bad "bad tag in state: --rollback should refuse" \
  || { grep -q 'GATEWAY_IMAGE_TAG=1.2.0' "$d/.env" && [ ! -f "$d/compose.calls" ] \
       && ok "bad tag in state: --rollback refuses, .env untouched" || bad "bad tag in state: side effects"; }

d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.2.0\n' > "$d/.env"
printf '{"installed_version":"1.2.0","previous":"1.1.0"}\n' > "$d/release/installed.json"
rmdir "$d/.rst-update"
run "$d" --rollback >/dev/null 2>&1 && grep -q 'GATEWAY_IMAGE_TAG=1.1.0' "$d/.env" \
  && grep -q '"installed_version":"1.1.0"' "$d/.rst-update/installed.json" \
  && ok "legacy state: imported once into .rst-update, rollback works" || bad "legacy state: not imported"

d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
echo "victim" > "$d/victim"
ln -s "$d/victim" "$d/release/installed.json" 2>/dev/null
rmdir "$d/.rst-update"
stage "$d" 1.2.0 >/dev/null; run "$d" >/dev/null 2>&1
[ "$(cat "$d/victim")" = "victim" ] && grep -q '"installed_version":"1.2.0"' "$d/.rst-update/installed.json" \
  && ok "symlink planted in ./release: not followed, state written under .rst-update" \
  || bad "symlink planted in ./release: victim=$(cat "$d/victim")"

# --- 13. compose up fails on the new version: reverted, not left half-done --
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
echo "compose-1.1.0" > "$d/docker-compose.prod.yml"; echo "caddy-1.1.0" > "$d/Caddyfile"
echo "1.2.0" > "$d/compose_fail_tag"
stage "$d" 1.2.0 >/dev/null
run "$d" >/dev/null 2>&1 && bad "compose up failure: should exit non-zero" \
  || { grep -q 'GATEWAY_IMAGE_TAG=1.1.0' "$d/.env" && [ "$(cat "$d/docker-compose.prod.yml")" = "compose-1.1.0" ] \
       && [ "$(cat "$d/Caddyfile")" = "caddy-1.1.0" ] && [ -f "$d/.rst-update/failed.json" ] \
       && tail -1 "$d/compose.calls" | grep -q 'tag=1.1.0' \
       && ok "compose up failure: tag + stack files reverted, old version restarted, failed.json" \
       || bad "compose up failure: .env=$(cat "$d/.env") compose=$(cat "$d/docker-compose.prod.yml")"; }

# --- 14. user database backed up before the switch, only BACKUP_KEEP kept ---
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
mkdir -p "$d/.rst-update/backups"
for i in 1 2 3; do echo old > "$d/.rst-update/backups/userdb-0.$i-to-1.0-x$i.dump"; touch -d "-$i hour" "$d/.rst-update/backups/userdb-0.$i-to-1.0-x$i.dump"; done
stage "$d" 1.2.0 >/dev/null
run "$d" >/dev/null 2>&1 \
  && n="$(ls "$d/.rst-update/backups"/userdb-*.dump | wc -l | tr -d ' ')" \
  && grep -lq PGDUMP "$d/.rst-update/backups"/userdb-1.1.0-to-1.2.0-*.dump && [ "$n" = 3 ] \
  && ok "backup: user database dumped before the switch, newest 3 kept" || bad "backup: n=${n:-?}"

# --- 15. no bundled user database: no backup, install still goes through ----
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"; : > "$d/no_userdb"
stage "$d" 1.2.0 >/dev/null
run "$d" >/dev/null 2>&1 && grep -q 'GATEWAY_IMAGE_TAG=1.2.0' "$d/.env" \
  && ! ls "$d/.rst-update/backups"/*.dump >/dev/null 2>&1 \
  && ok "backup: skipped without a bundled user database" || bad "backup: no-userdb path"

# --- 16. healthy but still the OLD image: not counted, rolled back -----------
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
echo "rst-ai-copilot-for-elastic-gateway:1.1.0" > "$d/wrong_image"
stage "$d" 1.2.0 >/dev/null
run "$d" >/dev/null 2>&1 && bad "stale image: should fail the health gate" \
  || { grep -q 'GATEWAY_IMAGE_TAG=1.1.0' "$d/.env" && [ -f "$d/.rst-update/failed.json" ] \
       && ok "stale image: a healthy old container does not pass for the new release" || bad "stale image: state wrong"; }

# --- 17. a lock left by a dead process is cleared --------------------------
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
mkdir -p "$d/.rst-update/.lock"; echo 999999 > "$d/.rst-update/.lock/pid"
stage "$d" 1.2.0 >/dev/null
run "$d" >/dev/null 2>&1 && grep -q 'GATEWAY_IMAGE_TAG=1.2.0' "$d/.env" \
  && ok "stale lock: dead owner's lock removed, update proceeds" || bad "stale lock: still blocked"

# --- one-click daemon (--serve) ---------------------------------------------
serve() { # serve <dir> — handle at most one request, as root would (but we aren't)
  local d="$1"
  SERVE_ONCE=1 SERVE_POLL=0 RST_UPDATE_ALLOW_NONROOT=1 GATEWAY_UID="$(id -u)" run "$d" --serve
}
request() { # request <dir> <json>
  mkdir -p "$1/release/spool"; printf '%s' "$2" > "$1/release/spool/request.json"
}
st() { sed -n "s/.*\"$2\":\"\([^\"]*\)\".*/\1/p" "$1/.rst-update/public/status.json"; }

# --- 18. a valid install request: installed, reported, request consumed ------
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
stage "$d" 1.2.0 >/dev/null
request "$d" '{"id":"job-0001-abcd","action":"install","version":"1.2.0","requested_by":"alice"}'
serve "$d" >"$d/serve.out" 2>&1; rc=$?
# rc 0 and no "unbound variable": the EXIT trap must still find the heartbeat pid
# after serve() has returned, or every success exits 1 and leaks the loop.
[ "$rc" = 0 ] && ! grep -q 'unbound variable' "$d/serve.out" \
  && [ "$(st "$d" state)" = succeeded ] && [ "$(st "$d" job_id)" = job-0001-abcd ] \
  && [ "$(st "$d" version_from)" = 1.1.0 ] && [ "$(st "$d" version_to)" = 1.2.0 ] \
  && [ "$(st "$d" requested_by)" = alice ] && grep -q 'GATEWAY_IMAGE_TAG=1.2.0' "$d/.env" \
  && [ ! -e "$d/release/spool/request.json" ] && grep -q 'step: health' "$d/.rst-update/public/job.log" \
  && [ -s "$d/.rst-update/public/heartbeat" ] \
  && ok "serve: install request → installed, status succeeded, log + heartbeat written" \
  || bad "serve: install rc=$rc state=$(st "$d" state) env=$(cat "$d/.env") $(grep -m1 unbound "$d/serve.out")"

# --- 19. a symlinked request is not followed --------------------------------
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
printf '{"id":"job-0002-abcd","action":"install","version":"1.2.0"}' > "$d/secret"
mkdir -p "$d/release/spool"; ln -s "$d/secret" "$d/release/spool/request.json" 2>/dev/null
if [ ! -L "$d/release/spool/request.json" ]; then
  # Git Bash without native symlinks makes ln -s a copy; CI (Linux) runs it for real.
  echo "SKIP: serve symlink test (this platform cannot create symlinks)"
else
  stage "$d" 1.2.0 >/dev/null
  serve "$d" >/dev/null 2>&1
  grep -q 'GATEWAY_IMAGE_TAG=1.1.0' "$d/.env" && [ -f "$d/secret" ] && [ ! -f "$d/loaded" ] \
    && ok "serve: symlinked request ignored, its target untouched" || bad "serve: symlink request acted on"
fi

# --- 20. bad fields are refused ---------------------------------------------
for body in '{"id":"x","action":"install","version":"1.2.0"}' \
            '{"id":"job-0003-abcd","action":"install","version":"1.2.0;rm -rf /"}' \
            '{"id":"job-0003-abcd","action":"exec","version":"1.2.0"}'; do
  d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
  stage "$d" 1.2.0 >/dev/null; request "$d" "$body"
  serve "$d" >/dev/null 2>&1
  grep -q 'GATEWAY_IMAGE_TAG=1.1.0' "$d/.env" && [ ! -f "$d/loaded" ] \
    && ok "serve: refused $(printf '%s' "$body" | cut -c1-48)" || bad "serve: accepted $body"
done

# --- 21. requested version differs from what is staged: failed, untouched ----
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
stage "$d" 1.2.0 >/dev/null
request "$d" '{"id":"job-0004-abcd","action":"install","version":"1.3.0"}'
serve "$d" >/dev/null 2>&1
[ "$(st "$d" state)" = failed ] && grep -q 'GATEWAY_IMAGE_TAG=1.1.0' "$d/.env" && [ ! -f "$d/loaded" ] \
  && st "$d" message | grep -q 'not the requested 1.3.0' \
  && ok "serve: version mismatch → failed, nothing installed, reason shown" || bad "serve: mismatch state=$(st "$d" state)"

# --- 22. health failure under the daemon: rolled_back ------------------------
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
stage "$d" 1.2.0 >/dev/null; echo 500 > "$d/health_state"
request "$d" '{"id":"job-0005-abcd","action":"install","version":"1.2.0"}'
serve "$d" >/dev/null 2>&1
[ "$(st "$d" state)" = rolled_back ] && grep -q 'GATEWAY_IMAGE_TAG=1.1.0' "$d/.env" \
  && ok "serve: failed health → state rolled_back" || bad "serve: health fail state=$(st "$d" state)"

# --- 23. rollback request ---------------------------------------------------
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
stage "$d" 1.2.0 >/dev/null; run "$d" >/dev/null 2>&1
request "$d" '{"id":"job-0006-abcd","action":"rollback"}'
serve "$d" >/dev/null 2>&1
[ "$(st "$d" state)" = succeeded ] && [ "$(st "$d" action)" = rollback ] && grep -q 'GATEWAY_IMAGE_TAG=1.1.0' "$d/.env" \
  && ok "serve: rollback request → previous version back" || bad "serve: rollback state=$(st "$d" state)"

# --- 24. a job cut off mid-way is reported as interrupted --------------------
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
mkdir -p "$d/.rst-update/public"
printf '{"job_id":"job-0007-abcd","action":"install","state":"running","step":"load","version_to":"1.2.0"}\n' > "$d/.rst-update/public/status.json"
serve "$d" >/dev/null 2>&1
[ "$(st "$d" state)" = interrupted ] && [ "$(st "$d" job_id)" = job-0007-abcd ] \
  && ok "serve: a job left running is marked interrupted on start" || bad "serve: interrupted state=$(st "$d" state)"

# --- 26. a directory planted as the request does not wedge the daemon -------
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
stage "$d" 1.2.0 >/dev/null
mkdir -p "$d/release/spool/request.json/x"
serve "$d" >/dev/null 2>&1
request "$d" '{"id":"job-0008-abcd","action":"install","version":"1.2.0"}'
serve "$d" >/dev/null 2>&1
[ "$(st "$d" state)" = succeeded ] && grep -q 'GATEWAY_IMAGE_TAG=1.2.0' "$d/.env" \
  && ok "serve: a directory planted as the request is discarded, the next request works" \
  || bad "serve: wedged by a planted directory (state=$(st "$d" state))"

# --- 27. a symlinked spool is dropped, never followed -----------------------
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
mkdir -p "$d/elsewhere"; printf '{"id":"job-0009-abcd","action":"install","version":"1.2.0"}' > "$d/elsewhere/request.json"
ln -s "$d/elsewhere" "$d/release/spool" 2>/dev/null
if [ ! -L "$d/release/spool" ]; then
  echo "SKIP: symlinked spool test (this platform cannot create symlinks)"
else
  stage "$d" 1.2.0 >/dev/null
  serve "$d" >/dev/null 2>&1
  grep -q 'GATEWAY_IMAGE_TAG=1.1.0' "$d/.env" && [ -f "$d/elsewhere/request.json" ] && [ ! -e "$d/release/spool" ] \
    && ok "serve: symlinked spool removed (link only), its target untouched" || bad "serve: symlinked spool followed"
fi

# --- 28. a failed .env rewrite under the daemon leaves .env intact -----------
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\nES_PASSWORD=secret\nJWT=abc\n' > "$d/.env"
real_awk="$(command -v awk)"
printf '#!/usr/bin/env bash\ncase "$*" in *GATEWAY_IMAGE_TAG*) exit 1 ;; esac\nexec "%s" "$@"\n' "$real_awk" > "$d/bin/awk"; chmod +x "$d/bin/awk"
stage "$d" 1.2.0 >/dev/null
request "$d" '{"id":"job-0010-abcd","action":"install","version":"1.2.0"}'
PATH="$d/bin:$PATH" serve "$d" >/dev/null 2>&1
grep -q 'ES_PASSWORD=secret' "$d/.env" && grep -q 'JWT=abc' "$d/.env" && grep -q 'GATEWAY_IMAGE_TAG=1.1.0' "$d/.env" \
  && [ "$(st "$d" state)" != succeeded ] \
  && ok "serve: failed .env rewrite stops the job, .env intact (errexit holds)" \
  || bad "serve: .env damaged: $(tr '\n' ' ' < "$d/.env") state=$(st "$d" state)"

# --- 29. a FIFO in place of the staged bundle times out instead of hanging ---
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
sha="$(stage "$d" 1.2.0)"
if rm -f "$d/release/staging/$sha" && mkfifo "$d/release/staging/$sha" 2>/dev/null && [ -p "$d/release/staging/$sha" ]; then
  # -f is false for a FIFO, so this is refused before the read; the timeout is
  # the backstop for a FIFO swapped in after that check.
  BUNDLE_READ_TIMEOUT=2 run "$d" >/dev/null 2>&1 && bad "fifo bundle: should fail" \
    || refused "$d" "fifo in staging: refused without hanging"
else
  echo "SKIP: fifo test (mkfifo unavailable)"
fi

# --- 30. one-click rollback refuses to fall back to the compose default ------
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
mkdir -p "$d/.rst-update"; printf '{"installed_version":"1.1.0","previous":""}\n' > "$d/.rst-update/installed.json"
request "$d" '{"id":"job-0011-abcd","action":"rollback"}'
serve "$d" >/dev/null 2>&1
[ "$(st "$d" state)" = failed ] && grep -q 'GATEWAY_IMAGE_TAG=1.1.0' "$d/.env" \
  && ok "serve: rollback with no recorded previous version is refused" || bad "serve: rollback to compose default allowed"

# --- 31. update history: one record per update, whoever ran it ---------------
hrec() { ls -1 "$1/.rst-update/public/history/"*.json 2>/dev/null | sort | tail -1; }   # newest record
hv() { sed -n "s/.*\"$2\":\"\([^\"]*\)\".*/\1/p" "$(hrec "$1")" 2>/dev/null; }
hcount() { ls -1 "$1/.rst-update/public/history/"*.json 2>/dev/null | wc -l | tr -d ' '; }

d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
stage "$d" 1.2.0 >/dev/null; run "$d" >/dev/null 2>&1
[ "$(hcount "$d")" = 1 ] && [ "$(hv "$d" state)" = succeeded ] && [ "$(hv "$d" method)" = cli ] \
  && [ "$(hv "$d" version_from)" = 1.1.0 ] && [ "$(hv "$d" version_to)" = 1.2.0 ] && [ "$(hv "$d" version_now)" = 1.2.0 ] \
  && [ -n "$(hv "$d" requested_by)" ] && [ -z "$(hv "$d" message)" ] \
  && grep -q '^## 1.2.0' "$(hrec "$d" | sed 's/json$/md/')" \
  && ok "history: a manual update is recorded, with the bundle's notes" || bad "history: manual update: $(cat "$(hrec "$d")" 2>/dev/null)"
sleep 1; run "$d" --rollback >/dev/null 2>&1
[ "$(hcount "$d")" = 2 ] && [ "$(hv "$d" action)" = rollback ] && [ "$(hv "$d" version_from)" = 1.2.0 ] \
  && [ "$(hv "$d" version_to)" = 1.1.0 ] && ok "history: --rollback is recorded" || bad "history: rollback: $(cat "$(hrec "$d")")"
run "$d" --prune-old >/dev/null 2>&1; run "$d" --rollback >/dev/null 2>&1
[ "$(hcount "$d")" = 2 ] && ok "history: other commands and refusals add nothing" || bad "history: count $(hcount "$d")"

d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
stage "$d" 1.2.0 >/dev/null; echo 500 > "$d/health_state"; run "$d" >/dev/null 2>&1
[ "$(hv "$d" state)" = rolled_back ] && [ "$(hv "$d" version_now)" = 1.1.0 ] && hv "$d" message | grep -q 'health check' \
  && ok "history: failed health check → rolled_back, reason, version still 1.1.0" || bad "history: failed: $(cat "$(hrec "$d")")"

d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
stage "$d" 1.2.0 >/dev/null
request "$d" '{"id":"job-0031-abcd","action":"install","version":"1.2.0","requested_by":"alice"}'
serve "$d" >/dev/null 2>&1
[ "$(hcount "$d")" = 1 ] && [ "$(hv "$d" method)" = online ] && [ "$(hv "$d" requested_by)" = alice ] \
  && [ "$(hv "$d" job_id)" = job-0031-abcd ] && [ "$(hv "$d" version_from)" = 1.1.0 ] \
  && ok "history: a one-click update is recorded once, as online" || bad "history: online: $(cat "$(hrec "$d")")"
sleep 1; request "$d" '{"id":"job-0032-abcd","action":"rollback"}'; serve "$d" >/dev/null 2>&1
[ "$(hcount "$d")" = 2 ] && [ "$(hv "$d" action)" = rollback ] && [ "$(hv "$d" version_to)" = 1.1.0 ] \
  && ok "history: a one-click rollback is recorded" || bad "history: online rollback: $(cat "$(hrec "$d")")"

d="$(make_env)"; : > "$d/.env"; mkdir -p "$d/.rst-update"
printf '{"installed_version":"1.1.0"}\n' > "$d/.rst-update/installed.json"
stage "$d" 1.2.0 >/dev/null
request "$d" '{"id":"job-0033-abcd","action":"install","version":"1.2.0","requested_by":"alice"}'
serve "$d" >/dev/null 2>&1
[ "$(hv "$d" version_from)" = 1.1.0 ] && [ "$(hv "$d" state)" = succeeded ] \
  && ok "history: no tag in .env → the source version comes from installed.json" \
  || bad "history: from installed.json: $(cat "$(hrec "$d")")"

# deploy.sh's entry point, and the limit on how many are kept
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.3.0\n' > "$d/.env"; echo '## 1.3.0' > "$d/n.md"
for i in 1 2 3 4; do
  HISTORY_KEEP=3 run "$d" --record offline succeeded 1.2.0 1.3.0 1.3.0 2026-12-24T00:00:00Z "$d/n.md" >/dev/null 2>&1
done
[ "$(hcount "$d")" = 3 ] && [ "$(ls "$d/.rst-update/public/history/"*.md | wc -l | tr -d ' ')" = 3 ] \
  && [ "$(hv "$d" method)" = offline ] && ok "history: --record writes offline updates, only HISTORY_KEEP stay" \
  || bad "history: --record count $(hcount "$d")"
n="$(hcount "$d")"
run "$d" --record offline succeeded '1.2.0"x' 1.3.0 1.3.0 2026-12-24T00:00:00Z "$d/n.md" >/dev/null 2>&1
run "$d" --record 'x;y' succeeded 1.2.0 1.3.0 1.3.0 2026-12-24T00:00:00Z "$d/n.md" >/dev/null 2>&1
[ "$(hcount "$d")" = "$n" ] && ok "history: --record refuses bad values" || bad "history: bad values written"

# --- 32. notes of many versions in the manifest change nothing for the installer ---
d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
RELEASE_NOTES_JSON="$(awk 'BEGIN { printf "[{\"notes_en\":\"say \\\"release_version\\\":\\\"9.9.9\\\" {\\\"kind\\\":\\\"bundle\\\"}\",\"version\":\"1.2.0\"}";
  for (i = 0; i < 420; i++) printf ",{\"notes_en\":\"line one\\nline two of some length, to fill the token up to its limit\",\"version\":\"1.1.%d\"}", i; printf "]" }')" \
  stage "$d" 1.2.0 >/dev/null
size="$(wc -c < "$d/release/staging/manifest.token" | tr -d ' ')"
run "$d" >/dev/null 2>&1 && grep -q 'GATEWAY_IMAGE_TAG=1.2.0' "$d/.env" && [ "$size" -gt 50000 ] && [ "$size" -lt 60000 ] \
  && ok "manifest with $size bytes of notes installs" || bad "manifest with notes: size=$size $(cat "$d/.env")"

# --- 25. --install-service writes the unit + env and starts it --------------
if [ "$(id -u)" = 0 ]; then
  d="$(make_env)"; printf 'GATEWAY_IMAGE_TAG=1.1.0\n' > "$d/.env"
  mkdir -p "$d/systemd"
  printf '#!/usr/bin/env bash\necho "$*" >> "%s/systemctl.calls"\n' "$d" > "$d/bin/systemctl"; chmod +x "$d/bin/systemctl"
  cp "$SCRIPT" "$d/rst-update.sh"
  PATH="$d/bin:$PATH" SYSTEMD_DIR="$d/systemd" COMPOSE_PROFILES=bundled-elk \
    RELEASE_DIR="$d/release" ENV_FILE="$d/.env" COMPOSE_FILE="a.yml:b.yml" \
    bash "$d/rst-update.sh" --install-service >/dev/null 2>&1
  u="$d/systemd/rst-ai-copilot-for-elastic-updater.service"
  [ -f "$u" ] && grep -q -- "--serve" "$u" && grep -q "Restart=always" "$u" \
    && grep -qx "COMPOSE_FILE=a.yml:b.yml" "$d/.rst-update/updater.env" \
    && grep -qx "COMPOSE_PROFILES=bundled-elk" "$d/.rst-update/updater.env" \
    && grep -q "enable --now rst-ai-copilot-for-elastic-updater" "$d/systemctl.calls" \
    && [ "$(stat -c %a "$d/.rst-update/updater.env")" = 600 ] \
    && ok "--install-service: unit + env (overlay compose, profiles) written, service enabled" \
    || bad "--install-service: unit/env wrong"
else
  echo "SKIP: --install-service test (needs root)"
fi

rm -rf "$KEYS"
echo "-----"
echo "rst-update.sh: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]

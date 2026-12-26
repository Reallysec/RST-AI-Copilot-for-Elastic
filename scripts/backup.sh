#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# SPDX-FileCopyrightText: 2026 Anhui Reallysec Information Technology Ltd.
# Elastic AI Copilot — 网关状态备份 / gateway state backup.
#
# 备份内容 / What it saves:
#   gateway-state-<ts>.tar.gz  网关可写状态 /app/state(settings / llm_providers /
#                              dashboards / license 激活记录 / 加密密钥)
#   host-files-<ts>.tar.gz     安装目录下的 .env + state/machine-id + state/server_guid
#                              (主机指纹的两半;丢了 license 要重新激活)
#   caddy-data-<ts>.tar.gz     Caddy 的 /data 卷(内置 CA 根证书 + 站点证书;丢了
#                              浏览器要重新信任新的根证书)
#   failed_cases-<ts>.yaml     反馈失败用例(有才留)
# ES 里的审计/知识库索引用 ES 原生快照备份,账号表用 pg_dump,见 docs/BACKUP.md。
#
# 用法 / Usage:  bash scripts/backup.sh [备份目录 / backup dir]   默认 ./backups
# 建议每日 cron 跑一次;自动保留 30 天。产物含密钥,按 600 权限写出,不打印内容。

set -euo pipefail

# Linux 上无影响;Windows Git-Bash 下防止 /app/state 被 MSYS 改写成 Windows 路径。
export MSYS_NO_PATHCONV=1

ROOT=$(cd "$(dirname "$0")/.." && pwd)           # 安装目录(.env、state/ 所在)
CONTAINER=${RST_GATEWAY_CONTAINER:-rst-ai-copilot-for-elastic-gateway}
CADDY=${RST_CADDY_CONTAINER:-rst-ai-copilot-for-elastic-caddy}
DEST=${1:-./backups}
TS=$(date +%Y%m%d-%H%M%S)

umask 077                                         # 备份里有密钥:只给属主读
mkdir -p "$DEST"
chmod 700 "$DEST" 2>/dev/null || true

if ! docker inspect "$CONTAINER" >/dev/null 2>&1; then
  echo "[backup] 错误 / error: 找不到容器 $CONTAINER (gateway not running?)" >&2
  exit 1
fi

echo "[backup] /app/state -> $DEST/gateway-state-$TS.tar.gz"
docker exec "$CONTAINER" tar czf - -C /app/state . > "$DEST/gateway-state-$TS.tar.gz"

# .env + 指纹两半。缺哪个就跳过哪个(手工部署可能没有 server_guid 文件)。
host_files=()
for f in .env state/machine-id state/server_guid; do
  [ -f "$ROOT/$f" ] && host_files+=("$f")
done
if [ "${#host_files[@]}" -gt 0 ]; then
  echo "[backup] ${host_files[*]} -> $DEST/host-files-$TS.tar.gz"
  tar czf "$DEST/host-files-$TS.tar.gz" -C "$ROOT" "${host_files[@]}"
else
  echo "[backup] 警告 / warning: $ROOT 下没有 .env / state/ (run from the install dir)" >&2
fi

if docker inspect "$CADDY" >/dev/null 2>&1; then
  echo "[backup] caddy /data -> $DEST/caddy-data-$TS.tar.gz"
  docker exec "$CADDY" tar czf - -C /data . > "$DEST/caddy-data-$TS.tar.gz"
else
  echo "[backup] 跳过 / skip: 找不到容器 $CADDY (set RST_CADDY_CONTAINER)" >&2
fi

echo "[backup] failed_cases.yaml -> $DEST/failed_cases-$TS.yaml"
docker exec "$CONTAINER" sh -c 'cat /app/eval/failed_cases.yaml 2>/dev/null || true' \
  > "$DEST/failed_cases-$TS.yaml"
# 空文件(还没有反馈)就不留
[ -s "$DEST/failed_cases-$TS.yaml" ] || rm -f "$DEST/failed_cases-$TS.yaml"

# 保留 30 天
for p in 'gateway-state-*.tar.gz' 'host-files-*.tar.gz' 'caddy-data-*.tar.gz' 'failed_cases-*.yaml'; do
  find "$DEST" -name "$p" -mtime +30 -delete 2>/dev/null || true
done

echo "[backup] 完成 / done. ES 审计/知识库索引请按 docs/BACKUP.md 做 ES 快照 (ES snapshot)."

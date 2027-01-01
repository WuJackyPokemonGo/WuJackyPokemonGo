#!/usr/bin/env bash
# 並行測試：bash scripts/member-credit-race/run.sh [輪數，預設 3]
# 每輪在暫存資料夾開一個全新的 PostgreSQL 16（只聽本機 socket），跑完就刪。全部假資料，不連任何外部資料庫。
# 需要 PostgreSQL 16；不在預設位置時用 PG_BIN 指定。以 root 執行時改用 postgres 帳號開資料庫。
set -euo pipefail
cd "$(dirname "$0")/../.."
B=${PG_BIN:-/usr/lib/postgresql/16/bin}
export RACE_TMP; RACE_TMP=$(mktemp -d /tmp/wjrace.XXXXXX); export RACE_HOST=$RACE_TMP/sock
as() { if [ "$(id -u)" = 0 ]; then su postgres -c "$1"; else bash -c "$1"; fi; }
stop() { as "$B/pg_ctl -D $RACE_TMP/data -m immediate stop" >/dev/null 2>&1 || true; }
trap 'stop; rm -rf "$RACE_TMP"' EXIT
(cd "$RACE_TMP" && npm init -y >/dev/null && npm install --silent --no-audit --no-fund pg@8.23.1)
echo "commit $(git rev-parse HEAD) 未提交的變更 $(git status --short | wc -l) 個"
for i in $(seq 1 "${1:-3}"); do
  echo "== 第 $i 輪"
  stop; rm -rf "$RACE_TMP/data" "$RACE_HOST"; mkdir -p "$RACE_TMP/data" "$RACE_HOST"; chmod 755 "$RACE_TMP"
  if [ "$(id -u)" = 0 ]; then chown postgres "$RACE_TMP/data" "$RACE_HOST"; fi
  as "$B/initdb -D $RACE_TMP/data -U postgres -A trust >/dev/null && $B/pg_ctl -D $RACE_TMP/data -o '-p 55432 -k $RACE_HOST -c listen_addresses=' -l $RACE_TMP/data/log -w start >/dev/null && $B/createdb -U postgres -h $RACE_HOST -p 55432 race"
  timeout 300 node scripts/member-credit-race/race.mjs
done

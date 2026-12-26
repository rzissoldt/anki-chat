#!/usr/bin/env bash
# Start the local Anki dev stack:
#   anki-mcp  Streamable HTTP MCP  (MCP_SERVER_URL, default http://127.0.0.1:8000/mcp)
#   anki-mcp  stats API            (SPRACHAPP_API_PORT, default 8780)
#   anki-chat Next.js              (http://localhost:3000)
#
# Inference (CHAT_API_URL), speech (STT/TTS), and AnkiConnect stay external.
#
# Usage:
#   scripts/dev-stack.sh          # start and follow logs (Ctrl-C stops all)
#   scripts/dev-stack.sh stop
#   scripts/dev-stack.sh status

set -euo pipefail

CHAT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MCP_ROOT="${ANKI_MCP_ROOT:-"$(cd "$CHAT_ROOT/../anki-mcp" && pwd)"}"
STATE_DIR="${ANKI_DEV_STATE_DIR:-"${TMPDIR:-/tmp}/anki-dev-stack"}"
CHAT_PORT="${CHAT_PORT:-3000}"

export PATH="${HOME}/.local/bin:${HOME}/.cargo/bin:/opt/homebrew/bin:${PATH}"

mkdir -p "$STATE_DIR"

if [[ -t 1 ]]; then
  C_MCP=$'\033[36m'
  C_API=$'\033[33m'
  C_CHAT=$'\033[32m'
  C_DIM=$'\033[2m'
  C_OFF=$'\033[0m'
else
  C_MCP="" C_API="" C_CHAT="" C_DIM="" C_OFF=""
fi

die() {
  printf 'error: %s\n' "$*" >&2
  exit 1
}

env_get() {
  local file="$1" key="$2" line val
  [[ -f "$file" ]] || return 0
  line="$(grep -E "^[[:space:]]*${key}=" "$file" | tail -n 1 || true)"
  [[ -n "$line" ]] || return 0
  val="${line#*=}"
  val="${val#"${val%%[![:space:]]*}"}"
  val="${val%"${val##*[![:space:]]}"}"
  val="${val%\"}"
  val="${val#\"}"
  val="${val%\'}"
  val="${val#\'}"
  printf '%s' "$val"
}

port_open() {
  nc -z -G 1 127.0.0.1 "$1" >/dev/null 2>&1
}

parse_http_url() {
  # Sets URL_HOST, URL_PORT, URL_PATH from $1 (http://host:port/path).
  local rest hostport
  rest="${1#http://}"
  rest="${rest#https://}"
  hostport="${rest%%/*}"
  URL_HOST="${hostport%%:*}"
  if [[ "$hostport" == *:* ]]; then
    URL_PORT="${hostport##*:}"
  else
    URL_PORT="80"
  fi
  if [[ "$rest" == */* ]]; then
    URL_PATH="/${rest#*/}"
  else
    URL_PATH="/"
  fi
  URL_PATH="${URL_PATH%%\?*}"
}

is_local_host() {
  case "$1" in
    127.0.0.1 | localhost | 0.0.0.0 | ::1) return 0 ;;
    *) return 1 ;;
  esac
}

pid_alive() {
  local pidfile="$1" pid
  [[ -f "$pidfile" ]] || return 1
  pid="$(cat "$pidfile" 2>/dev/null || true)"
  [[ -n "$pid" ]] || return 1
  kill -0 "$pid" 2>/dev/null
}

kill_tree() {
  local pid="$1" child
  for child in $(pgrep -P "$pid" 2>/dev/null || true); do
    kill_tree "$child"
  done
  kill "$pid" 2>/dev/null || true
}

stop_one() {
  local name="$1"
  local pidfile="$STATE_DIR/${name}.pid"
  local pid
  [[ -f "$pidfile" ]] || return 0
  pid="$(cat "$pidfile" 2>/dev/null || true)"
  if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
    kill_tree "$pid"
    local i
    for i in 1 2 3 4 5 6 7 8 9 10; do
      kill -0 "$pid" 2>/dev/null || break
      sleep 0.2
    done
    if kill -0 "$pid" 2>/dev/null; then
      kill -9 "$pid" 2>/dev/null || true
      for child in $(pgrep -P "$pid" 2>/dev/null || true); do
        kill -9 "$child" 2>/dev/null || true
      done
    fi
  fi
  rm -f "$pidfile"
}

stop_all() {
  if [[ -f "$STATE_DIR/tail.pid" ]]; then
    kill "$(cat "$STATE_DIR/tail.pid")" 2>/dev/null || true
    rm -f "$STATE_DIR/tail.pid"
  fi
  stop_one chat
  stop_one api
  stop_one mcp
}

require_tools() {
  command -v uv >/dev/null 2>&1 || die "uv is not on PATH (expected ~/.local/bin/uv)"
  command -v npm >/dev/null 2>&1 || die "npm is not on PATH"
  command -v nc >/dev/null 2>&1 || die "nc is not on PATH"
  command -v curl >/dev/null 2>&1 || die "curl is not on PATH"
  [[ -d "$MCP_ROOT" ]] || die "anki-mcp not found at $MCP_ROOT (set ANKI_MCP_ROOT)"
  [[ -f "$MCP_ROOT/pyproject.toml" ]] || die "$MCP_ROOT does not look like anki-mcp"
  [[ -f "$CHAT_ROOT/package.json" ]] || die "$CHAT_ROOT does not look like anki-chat"
  [[ -f "$MCP_ROOT/.env" ]] || die "missing $MCP_ROOT/.env — copy .env.example and edit it"
  [[ -f "$CHAT_ROOT/.env" ]] || die "missing $CHAT_ROOT/.env — copy .env.example and edit it"
  [[ -d "$CHAT_ROOT/node_modules" ]] || die "missing node_modules — run: (cd $CHAT_ROOT && npm ci)"
}

read_config() {
  local mcp_url stats_url
  mcp_url="$(env_get "$CHAT_ROOT/.env" MCP_SERVER_URL)"
  if [[ -z "$mcp_url" ]]; then
    mcp_url="http://127.0.0.1:8000/mcp"
    printf '%s\n' "warning: MCP_SERVER_URL is empty in anki-chat/.env; chat will start without tools." >&2
  fi
  parse_http_url "$mcp_url"
  MCP_URL="$mcp_url"
  MCP_HOST="$URL_HOST"
  MCP_PORT="$URL_PORT"
  MCP_PATH="$URL_PATH"
  START_MCP=0
  if is_local_host "$MCP_HOST"; then
    START_MCP=1
  fi

  API_HOST="$(env_get "$MCP_ROOT/.env" SPRACHAPP_API_HOST)"
  API_PORT="$(env_get "$MCP_ROOT/.env" SPRACHAPP_API_PORT)"
  API_HOST="${API_HOST:-127.0.0.1}"
  API_PORT="${API_PORT:-8780}"
  API_URL="http://127.0.0.1:${API_PORT}"

  stats_url="$(env_get "$CHAT_ROOT/.env" STATS_API_URL)"
  if [[ -n "$stats_url" && "$stats_url" != "$API_URL" && "$stats_url" != "${API_URL}/" ]]; then
    printf '%s\n' "warning: anki-chat STATS_API_URL=${stats_url} but the stats API will listen on ${API_URL}" >&2
  fi
}

assert_port_free() {
  local port="$1" name="$2"
  if port_open "$port"; then
    die "port ${port} is already in use (${name}). Run '$0 stop' or free the port."
  fi
}

launch() {
  local name="$1" workdir="$2"
  shift 2
  : >"$STATE_DIR/${name}.log"
  (
    cd "$workdir"
    exec "$@"
  ) >>"$STATE_DIR/${name}.log" 2>&1 &
  echo $! >"$STATE_DIR/${name}.pid"
}

wait_for_port() {
  local port="$1" name="$2" i
  for i in $(seq 1 120); do
    if port_open "$port"; then
      return 0
    fi
    if ! pid_alive "$STATE_DIR/${name}.pid"; then
      return 1
    fi
    sleep 0.5
  done
  return 1
}

wait_for_http() {
  local url="$1" name="$2" i
  for i in $(seq 1 120); do
    if curl -sf -o /dev/null --max-time 1 "$url"; then
      return 0
    fi
    if ! pid_alive "$STATE_DIR/${name}.pid"; then
      return 1
    fi
    sleep 0.5
  done
  return 1
}

show_log() {
  local name="$1"
  printf '\n--- %s log ---\n' "$name" >&2
  tail -n 40 "$STATE_DIR/${name}.log" >&2 || true
}

start_mcp() {
  [[ "$START_MCP" -eq 1 ]] || return 0
  assert_port_free "$MCP_PORT" "MCP"
  printf 'starting MCP  %s\n' "$MCP_URL"
  launch mcp "$MCP_ROOT" \
    env \
    MCP_BIND_HOST="$MCP_HOST" \
    MCP_BIND_PORT="$MCP_PORT" \
    MCP_BIND_PATH="$MCP_PATH" \
    uv run python -c '
import os
from sprachapp_mcp.mcp.server import mcp

mcp.run(
    transport="streamable-http",
    host=os.environ["MCP_BIND_HOST"],
    port=int(os.environ["MCP_BIND_PORT"]),
    streamable_http_path=os.environ["MCP_BIND_PATH"],
)
'
  if ! wait_for_port "$MCP_PORT" mcp; then
    show_log mcp
    die "MCP server did not start on port ${MCP_PORT}"
  fi
}

start_api() {
  local probe_host="127.0.0.1"
  assert_port_free "$API_PORT" "stats API"
  printf 'starting stats API  http://%s:%s\n' "$probe_host" "$API_PORT"
  launch api "$MCP_ROOT" uv run sprachapp-api
  if ! wait_for_http "${API_URL}/health" api; then
    show_log api
    die "stats API did not become healthy at ${API_URL}/health"
  fi
}

start_chat() {
  assert_port_free "$CHAT_PORT" "anki-chat"
  printf 'starting anki-chat  http://localhost:%s\n' "$CHAT_PORT"
  launch chat "$CHAT_ROOT" npm run dev -- --port "$CHAT_PORT"
  if ! wait_for_http "http://127.0.0.1:${CHAT_PORT}/api/health" chat; then
    show_log chat
    die "anki-chat did not become healthy on port ${CHAT_PORT}"
  fi
}

warn_optional() {
  if ! port_open 8765; then
    printf '%s\n' "note: AnkiConnect is not listening on 127.0.0.1:8765 (Anki sync will fail until Anki is open)." >&2
  fi
  if [[ ! -f "$CHAT_ROOT/data/cedict_ts.u8" || ! -f "$CHAT_ROOT/data/handedict.u8" ]]; then
    printf '%s\n' "note: dictionary files are missing. Hover definitions need: (cd $CHAT_ROOT && npm run dict:download)" >&2
  fi
  if [[ "$START_MCP" -eq 0 ]]; then
    printf '%s\n' "note: MCP_SERVER_URL is ${MCP_URL}; not starting a local MCP server." >&2
  fi
}

follow_logs() {
  touch "$STATE_DIR/mcp.log" "$STATE_DIR/api.log" "$STATE_DIR/chat.log"
  tail -n 20 -F "$STATE_DIR/mcp.log" "$STATE_DIR/api.log" "$STATE_DIR/chat.log" &
  echo $! >"$STATE_DIR/tail.pid"

  while true; do
    local name
    for name in mcp api chat; do
      [[ "$name" == mcp && "$START_MCP" -ne 1 ]] && continue
      if [[ ! -f "$STATE_DIR/${name}.pid" ]]; then
        return 0
      fi
      if ! pid_alive "$STATE_DIR/${name}.pid"; then
        printf '\n%s\n' "${name} exited." >&2
        show_log "$name"
        return 1
      fi
    done
    sleep 1
  done
}

cmd_status() {
  local name pidfile pid state
  printf '%-8s %-8s %s\n' "SERVICE" "PID" "STATE"
  for name in mcp api chat; do
    pidfile="$STATE_DIR/${name}.pid"
    if pid_alive "$pidfile"; then
      pid="$(cat "$pidfile")"
      state="running"
    elif [[ -f "$pidfile" ]]; then
      pid="$(cat "$pidfile")"
      state="dead"
    else
      pid="-"
      state="stopped"
    fi
    printf '%-8s %-8s %s\n' "$name" "$pid" "$state"
  done
  printf '\n'
  if port_open "${CHAT_PORT}"; then
    curl -sf --max-time 2 "http://127.0.0.1:${CHAT_PORT}/api/health" || true
    printf '\n'
  else
    printf 'chat   not listening on %s\n' "$CHAT_PORT"
  fi
  if port_open "${API_PORT}"; then
    curl -sf --max-time 2 "${API_URL}/health" || true
    printf '\n'
  else
    printf 'stats  not listening on %s\n' "$API_PORT"
  fi
  if [[ "${START_MCP:-0}" -eq 1 ]] && port_open "${MCP_PORT}"; then
    printf 'mcp    listening on %s\n' "$MCP_URL"
  elif [[ "${START_MCP:-0}" -eq 1 ]]; then
    printf 'mcp    not listening on %s\n' "$MCP_PORT"
  fi
}

cmd_start() {
  if pid_alive "$STATE_DIR/api.pid" || pid_alive "$STATE_DIR/chat.pid" || pid_alive "$STATE_DIR/mcp.pid"; then
    die "stack already has pid files in $STATE_DIR. Run '$0 status' or '$0 stop'."
  fi
  require_tools
  read_config
  warn_optional

  cleanup() {
    printf '\nstopping stack...\n'
    stop_all
  }
  trap 'cleanup; exit 0' INT TERM
  trap stop_all EXIT

  start_api
  start_mcp
  start_chat

  printf '\n%sready%s\n' "$C_CHAT" "$C_OFF"
  printf '  chat   http://localhost:%s\n' "$CHAT_PORT"
  printf '  stats  %s/health\n' "$API_URL"
  if [[ "$START_MCP" -eq 1 ]]; then
    printf '  mcp    %s\n' "$MCP_URL"
  fi
  printf '%slogs in %s — Ctrl-C stops all three%s\n\n' "$C_DIM" "$STATE_DIR" "$C_OFF"

  follow_logs || exit 1
}

usage() {
  cat <<EOF
Usage: $(basename "$0") [start|stop|status]

  start    Start MCP, stats API, and anki-chat. Follow logs until Ctrl-C.
  stop     Stop processes started by this script.
  status   Show pid files and health endpoints.

Environment:
  ANKI_MCP_ROOT   Path to anki-mcp (default: sibling of anki-chat)
  CHAT_PORT       Next.js port (default: 3000)
EOF
}

main() {
  local cmd="${1:-start}"
  case "$cmd" in
    start) cmd_start ;;
    stop)
      stop_all
      printf 'stopped\n'
      ;;
    status)
      read_config || true
      cmd_status
      ;;
    -h | --help | help) usage ;;
    *)
      usage >&2
      exit 1
      ;;
  esac
}

main "$@"

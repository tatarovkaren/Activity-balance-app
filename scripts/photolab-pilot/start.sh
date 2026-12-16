#!/usr/bin/env bash
set -euo pipefail
: "${PHOTOLAB_LLAMA:?Set path to llama-server}"
: "${PHOTOLAB_MODEL:?Set path to the model GGUF}"
: "${PHOTOLAB_MMPROJ:?Set path to the vision GGUF}"
export PHOTOLAB_MODEL_PORT="${PHOTOLAB_MODEL_PORT:-18058}"
export PHOTOLAB_MODEL_KEY="$(node -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))')"
export NODE_USE_ENV_PROXY=0
LLAMA_API_KEY="$PHOTOLAB_MODEL_KEY" "$PHOTOLAB_LLAMA" --offline --host 127.0.0.1 --port "$PHOTOLAB_MODEL_PORT" \
  --no-webui --no-cache-prompt --no-mmproj-offload --reasoning off --model "$PHOTOLAB_MODEL" \
  --mmproj "$PHOTOLAB_MMPROJ" --ctx-size 2048 --parallel 1 --threads 8 --log-disable &
model_pid=$!
server_pid=''
cleanup() {
  if [ -n "$server_pid" ]; then kill "$server_pid" 2>/dev/null || true; fi
  kill "$model_pid" 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
for ((i=0;i<45;i++)); do
  if curl -fs --noproxy '*' "http://127.0.0.1:$PHOTOLAB_MODEL_PORT/health" >/dev/null; then break; fi
  kill -0 "$model_pid" 2>/dev/null || { echo 'Local model could not start.' >&2; exit 1; }
  sleep 1
done
if ! curl -fs --noproxy '*' "http://127.0.0.1:$PHOTOLAB_MODEL_PORT/health" >/dev/null; then
  echo 'Local model not ready.' >&2
  exit 1
fi
node "$(dirname "$0")/server.mjs" &
server_pid=$!
wait "$server_pid"

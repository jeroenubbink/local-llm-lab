#!/usr/bin/env bash
# Task set 2, 3 repeats, on four Basalt models one after another. Blocks sleep while running. Stop: kill this script's pid.
[[ -z "${INHIBITED:-}" ]] && INHIBITED=1 exec systemd-inhibit --what=idle:sleep --mode=block --who="model tests" --why="tools/chain-set2.sh" "$0" "$@"
cd "$(dirname "$0")/.." || exit 1
run() {  # label port model start-command...
  local label=$1 port=$2 model=$3; shift 3; "$@" > "evals/results/serve-set2-$label.log" 2>&1 & S=$!
  for i in $(seq 120); do kill -0 $S 2>/dev/null || { echo "$label: server exited"; return; }; curl -sf -m 2 localhost:$port/health >/dev/null && break; sleep 5; done
  echo "== $label"; python3 -I evals/run.py --set 2 --model "$model" --repeat 3 --limit 1800; kill $S; wait $S 2>/dev/null
}
trap 'kill $S 2>/dev/null' EXIT
run mistral-nano 9954 basalt-mn/mistral-nano ./serve-new.sh mistral-nano
run gemma4-26b   9955 basalt-g4/gemma4-26b   ./serve-new.sh gemma4-26b
run qwen4        9950 basalt/qwen4           basalt/serve-qwen4.sh
run flash-next   9951 basalt-fn/flash-next   basalt/serve-flash-next.sh

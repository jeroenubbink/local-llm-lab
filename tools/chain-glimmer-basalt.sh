#!/usr/bin/env bash
# Glimmer STQ-3 on Basalt: speed, then test set x2. Blocks sleep while running. Stop: kill this script's pid.
[[ -z "${INHIBITED:-}" ]] && INHIBITED=1 exec systemd-inhibit --what=idle:sleep --mode=block --who="model tests" --why="tools/chain-glimmer-basalt.sh" "$0" "$@"
cd "$(dirname "$0")/.." || exit 1
python3 -I evals/speed2.py basalt-glimmer
basalt/serve-glimmer.sh > evals/results/serve-glimmer-basalt.log 2>&1 & S=$!; trap 'kill $S 2>/dev/null' EXIT
for i in $(seq 60); do curl -sf -m 2 localhost:9953/health >/dev/null && break; sleep 5; done
evals/run.py --model basalt-gl/glimmer3 --repeat 2 --limit 1800

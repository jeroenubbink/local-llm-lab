#!/usr/bin/env bash
# Qwen3.8-Flash-Next on Basalt, this PC only, port 9951 (pi: --model basalt-fn/flash-next). Same context and vision as the llama.cpp setup.
# Basalt page-locks its RAM copy of the experts: --ram-reserve-mib keeps 16 GB free for the desktop and games (the rest comes from the SSD).
cd "$(dirname "$0")/src" && exec ./bin/basalt serve "$HOME/ai/llm/models/Qwen3.8-FN-UD-IQ4_XS.basalt" --alias flash-next --kv int8 --fit-max-tokens \
  --max-context 131072 --vision dynamic --ram-reserve-mib 16384 --host 127.0.0.1 --port 9951 "$@"

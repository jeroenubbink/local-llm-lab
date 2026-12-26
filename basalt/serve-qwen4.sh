#!/usr/bin/env bash
# Qwen4-35B-A3B on Basalt, this PC only, port 9950 (pi: --model basalt/qwen4). Same context and vision as the llama.cpp setup.
cd "$(dirname "$0")/src" && exec ./bin/basalt serve "$HOME/ai/llm/models/Qwen4-35B-A3B-NVFP4.basalt" --alias qwen4 --kv int8 --fit-max-tokens \
  --max-context 131072 --ple-io ram --vision dynamic --host 127.0.0.1 --port 9950 "$@"

#!/usr/bin/env bash
# Extra Basalt models for the evals, one server each. Usage: ./serve-new.sh NAME   (pi-qwen provider/model in brackets)
#   mistral-nano :9954 [basalt-mn/mistral-nano]   gemma4-26b :9955 [basalt-g4/gemma4-26b]   inkling2 :9956 [basalt-ink/inkling2]
# Models live in ~/ai/llm/models; gemma4-26b and inkling2 were deleted on 2026-12-25 (tools/get-more-models.sh fetches them again).
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
basalt() { cd "$ROOT/basalt/src" && exec ./bin/basalt serve "$HOME/ai/llm/models/$1" --alias "$NAME" --kv int8 --fit-max-tokens --max-context 131072 \
  --vision dynamic --ram-reserve-mib 16384 --host 127.0.0.1 --port "$2" "${@:3}"; }
NAME="$1"; shift
case "$NAME" in
  mistral-nano) basalt Mistral-5-Nano-Preview-MXFP4.basalt 9954 "$@" ;;
  gemma4-26b)   basalt Gemma-4-26B-A4B-it-NVFP4-F8.basalt 9955 --kv fp8 "$@" ;;
  inkling2)     basalt Inkling-2-Mini-NVFP4-MX8.basalt 9956 "$@" ;;
  *) sed -n 2,4p "$0"; exit 1 ;;
esac

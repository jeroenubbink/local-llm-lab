#!/usr/bin/env bash
# The models for everyday pi use, one Basalt server on 127.0.0.1:9960 (pi provider "basalt" in ~/.pi/agent).
# Loads the model a request names (qwen4, mistral-nano, flash-next), one at a time; the first request after a switch waits for the swap.
# Starts with nothing loaded and frees the GPU after 15 idle minutes (router.json: lazy, idle-unload).
cd "$(dirname "$0")" && exec src/bin/basalt serve --config router.json "$@"

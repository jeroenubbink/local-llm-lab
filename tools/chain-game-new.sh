#!/usr/bin/env bash
# Game runs for Gemma 4 and Mistral Nano, then stop the servers the runner started. evals/game blocks sleep only while it runs.
cd "$(dirname "$0")/.." || exit 1
evals/game resume
for port in 9954 9955; do pid=$(ss -ltnpH "sport = :$port" | grep -o 'pid=[0-9]*' | head -1 | cut -d= -f2); [[ -n "$pid" ]] && kill "$pid"; done
evals/game status

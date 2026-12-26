#!/usr/bin/env bash
# For evals/game: starts mistral-nano through serve-new.sh
exec "$(dirname "$0")/../serve-new.sh" mistral-nano "$@"

#!/usr/bin/env bash
# For evals/game: starts gemma4-26b through serve-new.sh
exec "$(dirname "$0")/../serve-new.sh" gemma4-26b "$@"

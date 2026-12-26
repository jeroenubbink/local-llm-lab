#!/usr/bin/env bash
# Download the 3-bit Basalt pack of Muse Glimmer 1.5 (STQ 3.00bpw, 14.9 GB, community upload by florian862-art), capped at 800 Mbit/s. Safe to stop and rerun: it resumes.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"; DEST="$HOME/ai/llm/models"
URL=https://huggingface.co
BYTES=$(( ${MBIT:-800} * 125000 ))   # cap in Mbit/s, set MBIT to change it
while read -r size sum repo file; do
  out="$DEST/$file"; mkdir -p "$(dirname "$out")"
  if [[ ! -f "$out" ]]; then
    echo "$(date +%T) downloading $file"
    if [[ "$(stat -c %s "$out.part" 2>/dev/null || echo 0)" != "$size" ]]; then
      trickle -s -d $((BYTES / 1024)) curl -fsSL --limit-rate "$BYTES" --retry 10 --retry-delay 5 -C - -o "$out.part" "$URL/$repo/resolve/main/$file"
    fi
    echo "$sum  $out.part" | nice -n 19 sha256sum -c --quiet || { echo "CHECKSUM FAILED: $out.part"; exit 1; }
    mv "$out.part" "$out"
  fi
  echo "$(date +%T) OK $file"
done <<'F'
14878690804 5331df43e820378e271b54d5f964c0a4f6859ce45cc21c9a21c9a3fdf40182ed florian862-art/Muse-Glimmer-1.5-30B-STQ-Basalt Muse-Glimmer-1.5-30B-STQ-3.00bpw-Attn3.50.basalt
F
echo "$(date +%T) ALL DONE"

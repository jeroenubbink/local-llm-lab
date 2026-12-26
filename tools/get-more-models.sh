#!/usr/bin/env bash
# Download extra models to try (Basalt packs and llama.cpp GGUFs), 125 GB in all, capped at 800 Mbit/s. Safe to stop and rerun: it resumes.
# Each line: size sha256 repo file destination (relative to the project folder).
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BYTES=$(( ${MBIT:-800} * 125000 ))   # cap in Mbit/s, set MBIT to change it
while read -r size sum repo file dest; do
  out="$ROOT/$dest/$file"; mkdir -p "$(dirname "$out")"
  if [[ ! -f "$out" ]]; then
    echo "$(date +%T) downloading $file"
    if [[ "$(stat -c %s "$out.part" 2>/dev/null || echo 0)" != "$size" ]]; then
      trickle -s -d $((BYTES / 1024)) curl -fsSL --limit-rate "$BYTES" --retry 10 --retry-delay 5 -C - -o "$out.part" "https://huggingface.co/$repo/resolve/main/$file"
    fi
    echo "$sum  $out.part" | nice -n 19 sha256sum -c --quiet || { echo "CHECKSUM FAILED: $out.part"; exit 1; }
    mv "$out.part" "$out"
  fi
  echo "$(date +%T) OK $file"
done <<'F'
59214119810 a4112e8130f4ac34979a4e3b41ef93327786e5cb85a8ccc64d8a25a653fcc200 jesdga/Mistral-5-Nano-Basalt Mistral-5-Nano-Preview-MXFP4.basalt ../../ai/llm/models
18425226881 47b5c5a4fcabee663544a4a6b1f7551bfe780b4925b02b6f1cd0ff5ae8e2db9d jesdga/Gemma-4-Basalt Gemma-4-26B-A4B-it-NVFP4-F8.basalt ../../ai/llm/models
19606374189 28ec70723feaa037942a02f55b9d5e898276f3e62a3b1fa083745f932a041b99 jesdga/Inkling-2-Mini-Basalt Inkling-2-Mini-NVFP4-MX8.basalt ../../ai/llm/models
F
echo "$(date +%T) ALL DONE"


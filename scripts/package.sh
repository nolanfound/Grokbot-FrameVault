#!/usr/bin/env bash
# Build the Chrome Web Store zip from the extension files at the repo root.
set -euo pipefail
cd "$(dirname "$0")/.."

node tests/run.mjs

VERSION=$(python3 -c "import json; print(json.load(open('manifest.json'))['version'])")
mkdir -p dist
OUT="dist/yingxia-v${VERSION}.zip"
rm -f "$OUT"
zip -r "$OUT" \
  manifest.json background.js inject.js content.js content.css \
  sidepanel.html sidepanel.js sidepanel.css rules.json \
  offscreen.html offscreen.js \
  icons _locales \
  -x "*/.DS_Store" > /dev/null
echo "built $OUT"
unzip -l "$OUT"

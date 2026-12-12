#!/usr/bin/env bash
# Builds the runner's test modules with the WASI SDK: build.sh <wasi-sdk folder> <output folder>
set -euo pipefail
SDK="$1"
OUT="$2"
HERE="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$OUT"
for src in "$HERE"/*.c; do
  name="$(basename "$src" .c)"
  "$SDK/bin/clang" --target=wasm32-wasip1 -O2 -mexec-model=reactor \
    -Wl,--import-memory -Wl,--allow-undefined -Wl,--strip-all \
    -o "$OUT/$name.wasm" "$src"
done
ls -l "$OUT"

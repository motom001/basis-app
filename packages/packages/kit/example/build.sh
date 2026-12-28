#!/usr/bin/env bash
# Builds code/package.wasm. basis-registry build sets WASI_SDK and BASIS_KIT and runs this in the package folder.
set -euo pipefail
"$WASI_SDK/bin/clang" --target=wasm32-wasip1 -O2 -Wall -Wextra -Werror -mexec-model=reactor \
  -Wl,--import-memory -Wl,--strip-all -I "$BASIS_KIT" \
  -o code/package.wasm code/main.c "$BASIS_KIT"/*.c

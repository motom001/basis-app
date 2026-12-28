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

# The code kit: its test module once per ABI, from C++, and its example with its own build.sh.
export WASI_SDK="$SDK" BASIS_KIT="$HERE/../kit"
kit() {
  "$SDK/bin/clang" --target=wasm32-wasip1 -O2 -Wall -Wextra -Werror -mexec-model=reactor -I "$BASIS_KIT" \
    -Wl,--import-memory -Wl,--strip-all -o "$OUT/$1.wasm" "${@:2}" "$BASIS_KIT"/*.c
}
kit kit "$HERE/kit/kit.c"
kit kit-dms -DKIT_DMS "$HERE/kit/kit.c"
kit kit-cpp -fno-exceptions "$HERE/kit/cpp.cpp" -lc++ -lc++abi
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir "$work/code"
cp "$BASIS_KIT/example/main.c" "$work/code/"
(cd "$work" && bash "$BASIS_KIT/example/build.sh")
mv "$work/code/package.wasm" "$OUT/kit-example.wasm"
ls -l "$OUT"

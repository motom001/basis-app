#!/usr/bin/env bash
# Fetches the WASI SDK in a fixed version and checks its checksum. Prints the folder.
# From Ablago's registry (motom001/dms-registry, werkzeuge/wasi-sdk.sh). Linux x86_64 only, like CI.
set -euo pipefail
VERSION=25
SHA256=52640dde13599bf127a95499e61d6d640256119456d1af8897ab6725bcf3d89c
FILE="wasi-sdk-${VERSION}.0-x86_64-linux"
TARGET="${1:-${XDG_CACHE_HOME:-$HOME/.cache}/basis-app}"
mkdir -p "$TARGET"
if [ ! -x "$TARGET/$FILE/bin/clang" ]; then
  tmp=$(mktemp)
  curl -fsSL --retry 3 -o "$tmp" "https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-${VERSION}/${FILE}.tar.gz"
  echo "$SHA256  $tmp" | sha256sum -c --quiet - >&2
  tar -xzf "$tmp" -C "$TARGET"
  rm -f "$tmp"
fi
echo "$TARGET/$FILE"

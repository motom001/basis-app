#!/usr/bin/env bash
# Uploads what feed.mjs got ready: first the videos, then the lists and the pages that name them. Nothing is deleted
# there, because the web space keeps files of its own (.well-known for its certificate).
#   CDN_HOST=… CDN_USER=… LFTP_PASSWORD=… scripts/videos/upload.sh <folder>
# The sign-in leads straight into the folder of cdn.basis-app.de, so no folder is named here. CDN_HOST is the name
# in the certificate of the FTP server (*.netcup.net), not the own domain.
set -euo pipefail
cd "$1"
for name in CDN_HOST CDN_USER LFTP_PASSWORD; do
  [ -n "${!name:-}" ] || { echo "::error::$name is missing (docs/guides/videos.md)"; exit 1; }
done
# One connection and long pauses: the server turns away whoever comes too often.
# All commands stand on one line: with a new line between them lftp runs them before it connects.
commands=(
  "set cmd:fail-exit true"
  "set ftp:ssl-force true" "set ssl:verify-certificate true" "set ftp:passive-mode true"
  "set net:timeout 30" "set net:max-retries 3" "set net:reconnect-interval-base 20"
  # Answers of the server, so that a failure says why.
  "debug -t 2"
)
for pair in "media videos" "list videos" "pages ."; do
  # An empty folder is left out: then nothing of this kind is new.
  if [ -n "$(find "${pair%% *}" -type f -print -quit 2> /dev/null)" ]; then
    commands+=("mirror -R --verbose=1 --parallel=1 $pair")
  fi
done
commands+=("bye")
# Now and then the server does not answer for some minutes; what has arrived by then is not sent again.
for pause in 120 240 0; do
  lftp --env-password -e "$(printf '%s; ' "${commands[@]}")" "ftp://$CDN_USER@$CDN_HOST" && exit 0
  [ "$pause" = 0 ] || { echo "The upload broke off, next try in $pause seconds."; sleep "$pause"; }
done
exit 1

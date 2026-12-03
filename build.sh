#!/usr/bin/env bash
set -euo pipefail
# Publish only explicit site files and authorized static browser exports.
cd "$(dirname "$0")"
rm -rf public
mkdir -p public
cp index.html public/index.html
cp _headers public/_headers
if [ -d games ]; then
  if find games -type l -print -quit | grep -q .; then
    echo "Refusing symbolic links in games/" >&2; exit 1
  fi
  if find games -type f -size +26214400c -print -quit | grep -q .; then
    echo "A game asset exceeds the Workers static asset limit (25 MiB)." >&2
    echo "Keep it out of this static deployment and use an authorized storage design." >&2
    exit 1
  fi
  cp -R games public/games
fi

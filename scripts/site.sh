#!/bin/bash
# Copy the public site, and only that, to a folder: scripts/site.sh <empty folder>
# Everything here can be opened by anyone, so files are named one by one. Hidden files hold keys.
set -euo pipefail
cd "$(dirname "$0")/.."
out=$1
cp -R index.html admin.html _headers sw.js manifest.webmanifest flags.json css js assets "$out/"
find "$out" -name '.DS_Store' -delete
bad=$(find "$out" -mindepth 1 -name '.*'; [ -f .admin-token ] && grep -rlF -f .admin-token "$out" || true)
[ -z "$bad" ] || { echo "Private files in the site: $bad"; exit 1; }

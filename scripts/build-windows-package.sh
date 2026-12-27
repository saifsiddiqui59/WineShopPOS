#!/usr/bin/env bash
# Builds the shop's one-time Windows package: build-windows-package.sh <out.zip> [app name] [site address]
set -euo pipefail
out=$(realpath -m "$1") name=${2:-WineShopPOS} live=https://wineshoppos.z29.web.core.windows.net/
site=${3:-$live}
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
for file in Setup.cmd Remove.cmd README.txt; do
  sed -e "s|APP_NAME=WineShopPOS\"|APP_NAME=$name\"|" -e "s|$live|$site|" "WineShopPOS_Windows_App_$file" > "$work/WineShopPOS_Windows_App_$file"
done
mv "$work/WineShopPOS_Windows_App_README.txt" "$work/README.txt"
rm -f "$out"
(cd "$work" && zip -q -X -l "$out" ./*) # -l: Windows line ends

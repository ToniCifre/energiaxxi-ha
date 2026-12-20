#!/usr/bin/env bash
# Copy custom_components/energiaxxi to the Home Assistant server.
# Python changes need a Home Assistant restart afterwards.
set -euo pipefail

HOST="${HA_HOST:-domotich@domoreaper}"
DEST=/home/domotich/docker/smart-home/data/homeassistant/config/custom_components/

cd "$(dirname "$0")/.."

# scp can't exclude files: copy to a temp dir without __pycache__ first.
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
cp -r custom_components/energiaxxi "$tmp/"
find "$tmp" -name __pycache__ -type d -prune -exec rm -rf {} +

scp -r "$tmp/energiaxxi" "$HOST:$DEST"

#!/bin/sh
# Entry for .replit: runs pnpm through Corepack at the pinned version. Usage: sh scripts/replit.sh dev|build|start
set -eu
cd "$(dirname "$0")/.."
export COREPACK_DEFAULT_TO_LATEST=0 COREPACK_ENABLE_DOWNLOAD_PROMPT=0
case "${1:-}" in
  dev) corepack pnpm install --frozen-lockfile --prod=false && exec corepack pnpm dev ;;
  build) corepack pnpm install --frozen-lockfile --prod=false && exec corepack pnpm build ;;
  start) exec corepack pnpm start ;;
  *) echo "usage: sh scripts/replit.sh dev|build|start" >&2; exit 2 ;;
esac

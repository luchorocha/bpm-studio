#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
IOS_XTOOL_DIR="$ROOT_DIR/ios-xtool"
WEB_APP_DIR="$IOS_XTOOL_DIR/Resources/WebApp"
ICON_SRC="$ROOT_DIR/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png"

ACTION="${1:-build}"
if [ "$#" -gt 0 ]; then
  shift
fi

SKIP_WEB_BUILD=false

usage() {
  cat <<'EOF'
Usage: ios-xtool.sh <build|ipa|run> [--no-web-build] [-h|--help]

Builds the BPM Studio web bundle, syncs it into ios-xtool/Resources/WebApp,
and runs xtool to build, package (.ipa), or deploy/launch on a connected iOS device.

Commands:
  build             Build ios-xtool/xtool/bpm_studio.app (default)
  ipa               Package ios-xtool/xtool/bpm_studio.ipa
  run               Build, sign, install, and launch on a connected iOS device

Options:
  --no-web-build    Reuse existing dist/ instead of running `npm run build`
  -h, --help        Show this help message
EOF
}

case "$ACTION" in
  build|ipa|run)
    ;;
  -h|--help)
    usage
    exit 0
    ;;
  *)
    echo "Unknown command: $ACTION" >&2
    usage >&2
    exit 1
    ;;
esac

while [ "$#" -gt 0 ]; do
  case "$1" in
    --no-web-build)
      SKIP_WEB_BUILD=true
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

if ! command -v xtool >/dev/null 2>&1; then
  echo "Error: 'xtool' not found on PATH." >&2
  exit 1
fi

if [ "$SKIP_WEB_BUILD" = false ]; then
  npm --prefix "$ROOT_DIR" run build
elif [ ! -d "$ROOT_DIR/dist" ]; then
  echo "Error: dist/ not found at $ROOT_DIR/dist. Run without --no-web-build first." >&2
  exit 1
fi

rm -rf "$WEB_APP_DIR"
mkdir -p "$WEB_APP_DIR"
cp -a "$ROOT_DIR/dist/." "$WEB_APP_DIR/"

if [ -f "$ICON_SRC" ]; then
  cp "$ICON_SRC" "$IOS_XTOOL_DIR/Resources/AppIcon.png"
fi

cd "$IOS_XTOOL_DIR"
if command -v mise >/dev/null 2>&1; then
  mise trust >/dev/null 2>&1 || true
fi

case "$ACTION" in
  build)
    xtool dev build
    ;;
  ipa)
    xtool dev build --ipa
    ;;
  run)
    xtool dev run
    ;;
esac

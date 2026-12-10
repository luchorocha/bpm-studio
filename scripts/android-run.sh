#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APK_PATH="$ROOT_DIR/android/app/build/outputs/apk/debug/app-debug.apk"
COMPONENT="com.bpmstudio.app/.MainActivity"
REBUILD=false
SERIAL=""

usage() {
  cat <<'EOF'
Usage: android-run.sh [--build] [-s <serial>] [-h|--help]

Installs the debug APK on a connected Android device/emulator via adb and launches BPM Studio.

Options:
  -b, --build          Rebuild the debug APK (npm run native:android:apk) before installing
  -s, --serial <id>    Target a specific adb device serial (or set ANDROID_SERIAL)
  -h, --help           Show this help message
EOF
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    -b|--build)
      REBUILD=true
      shift
      ;;
    -s|--serial)
      if [ "$#" -lt 2 ]; then
        echo "Error: $1 requires a device serial." >&2
        exit 1
      fi
      SERIAL="$2"
      shift 2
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

resolve_adb() {
  if command -v adb >/dev/null 2>&1; then
    command -v adb
    return
  fi
  for candidate in \
    "${ANDROID_HOME:-}/platform-tools/adb" \
    "${ANDROID_SDK_ROOT:-}/platform-tools/adb" \
    "$HOME/Android/Sdk/platform-tools/adb"
  do
    if [ -n "$candidate" ] && [ -x "$candidate" ]; then
      echo "$candidate"
      return
    fi
  done
  return 1
}

ADB_BIN="$(resolve_adb || true)"
if [ -z "$ADB_BIN" ]; then
  echo "Error: 'adb' not found on PATH or in Android SDK platform-tools." >&2
  exit 1
fi

ADB_ARGS=()
if [ -n "$SERIAL" ]; then
  ADB_ARGS+=(-s "$SERIAL")
fi

if [ "$REBUILD" = true ]; then
  npm --prefix "$ROOT_DIR" run native:android:apk
elif [ ! -f "$APK_PATH" ]; then
  echo "Error: Debug APK not found at $APK_PATH" >&2
  echo "Run with --build (e.g. 'npm run native:android:run -- --build') or 'npm run native:android:apk' first." >&2
  exit 1
fi

DEVICE_STATE="$("$ADB_BIN" "${ADB_ARGS[@]}" get-state 2>/dev/null || true)"
if [ "$DEVICE_STATE" != "device" ]; then
  echo "Error: No ready Android device or emulator detected." >&2
  echo "Connect a device with USB debugging enabled (or start an emulator) and retry." >&2
  "$ADB_BIN" devices -l >&2 || true
  exit 1
fi

"$ADB_BIN" "${ADB_ARGS[@]}" install -r "$APK_PATH"
"$ADB_BIN" "${ADB_ARGS[@]}" shell am start -n "$COMPONENT"

#!/usr/bin/env bash
# Install an APK onto a remote ADB device and run Maestro smoke verification.
set -euo pipefail

DEVICE="${ADB_DEVICE:-172.25.126.135:16384}"
APK_PATH="${1:?Usage: $0 <path-to-apk>}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MOBILE_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
OUT_DIR="${VERIFY_OUT_DIR:-$MOBILE_DIR/.verify-artifacts}"

mkdir -p "$OUT_DIR"

echo "[1/4] Connecting to ADB device: $DEVICE"
adb connect "$DEVICE" >/dev/null
adb -s "$DEVICE" wait-for-device

echo "[2/4] Installing APK: $APK_PATH"
adb -s "$DEVICE" install -r "$APK_PATH"

echo "[3/4] Clearing logcat and running Maestro smoke flow"
adb -s "$DEVICE" logcat -c
MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true \
  maestro --device "$DEVICE" test "$MOBILE_DIR/.maestro/smoke.yaml" \
  --debug-output "$OUT_DIR"

echo "[4/4] Capturing post-test screenshot and error logs"
adb -s "$DEVICE" exec-out screencap -p > "$OUT_DIR/final-screen.png" || true
adb -s "$DEVICE" logcat -d -t 300 "*:E" > "$OUT_DIR/logcat-errors.txt" || true

echo "Verification passed! Artifacts saved to: $OUT_DIR"

# Multica Android (`adr` branch)

Personal Android adaptation of [`apps/mobile`](./README.md) targeting Multica Cloud (`https://api.multica.ai` / `https://multica.ai`). Kept modular so `upstream/main` syncs cleanly into `adr` with minimal conflicts.

## What changed on `adr`

- `apps/mobile/app.config.ts`: Added `android` package IDs (`com.fronttechleo.multica`, overrideable via `EXPO_ANDROID_PACKAGE_*`), adaptive icon, `softwareKeyboardLayoutMode: "resize"`, and blocked unused permissions.
- `apps/mobile/plugins/with-fbjni-pin.js`: Pins `com.facebook.fbjni:fbjni:0.7.0` to match React Native's NDK `libc++_shared.so` (avoids startup `SoLoaderDSONotFoundError` pulled by `react-native-shiki-engine`).
- `apps/mobile/plugins/with-android-theme-colors.js`: Sets `colorAccent` to Multica's brand blue (`#486ee0`).
- `apps/mobile/lib/action-sheet.ts` + `apps/mobile/components/action-sheet-host.tsx`: Cross-platform `showActionSheet` using native `ActionSheetIOS` on iOS and a themed bottom-sheet modal on Android.
- `apps/mobile/app/(app)/[workspace]/(tabs)/_layout.tsx`, `apps/mobile/components/nav/more-tab-dropdown.tsx`, `apps/mobile/app/(app)/[workspace]/switch-workspace.tsx`: Added `Ionicons` fallbacks for iOS-only `sf:` SF Symbols.
- `apps/mobile/components/issue/pickers/due-date-picker-body.tsx`: Uses Android calendar dialog (`display="calendar"`) instead of iOS-only inline spinner.
- `.github/workflows/android-adr-build.yml`: Independent GitHub Actions workflow building `arm64-v8a,x86_64` APKs and publishing to the `adr-latest` pre-release.

## Remote verification loop

```bash
# Install APK on remote device / emulator and run Maestro smoke flow
./apps/mobile/scripts/remote-verify.sh path/to/app-release.apk
```

## Syncing with upstream

```bash
git fetch upstream
git checkout main && git merge --ff-only upstream/main
git checkout adr && git rebase upstream/main
pnpm install
pnpm --filter @multica/mobile typecheck && pnpm --filter @multica/mobile lint && pnpm --filter @multica/mobile test
```

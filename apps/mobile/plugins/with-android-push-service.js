/**
 * Expo config plugin: add Android Foreground Service (dataSync) + high-priority
 * heads-up notification channel + OkHttp WebSocket listener (`MulticaRealtimeService`)
 * and React Native bridge (`MulticaPushModule` / `MulticaPushPackage`).
 *
 * Does not require Google Play Services (FCM), works on domestic Android ROMs and
 * emulators, and stays isolated from upstream mobile files.
 */
const fs = require("node:fs");
const path = require("node:path");
const {
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
} = require("expo/config-plugins");

const PUSH_PERMISSIONS = [
  "android.permission.POST_NOTIFICATIONS",
  "android.permission.FOREGROUND_SERVICE",
  "android.permission.FOREGROUND_SERVICE_DATA_SYNC",
  "android.permission.WAKE_LOCK",
];

const SERVICE_NAME = ".push.MulticaRealtimeService";

const KOTLIN_FILES = [
  "NotificationHelper.kt",
  "MulticaRealtimeService.kt",
  "MulticaPushModule.kt",
  "MulticaPushPackage.kt",
];

function addAndroidPushManifestEntries(manifest) {
  const root = manifest.manifest;
  if (!root["uses-permission"]) root["uses-permission"] = [];
  const existingPerms = new Set(
    root["uses-permission"].map((entry) => entry.$?.["android:name"]),
  );
  for (const perm of PUSH_PERMISSIONS) {
    if (!existingPerms.has(perm)) {
      root["uses-permission"].push({ $: { "android:name": perm } });
    }
  }

  const app = root.application?.[0];
  if (app) {
    if (!app.service) app.service = [];
    const hasService = app.service.some(
      (svc) => svc.$?.["android:name"] === SERVICE_NAME,
    );
    if (!hasService) {
      app.service.push({
        $: {
          "android:name": SERVICE_NAME,
          "android:enabled": "true",
          "android:exported": "false",
          "android:foregroundServiceType": "dataSync",
        },
      });
    }
  }
  return manifest;
}

function registerPushPackageInMainApplication(contents, pkg) {
  const importLine = `import ${pkg}.push.MulticaPushPackage`;
  if (!contents.includes(importLine)) {
    contents = contents.replace(
      /^(package\s+[^\n]+\n)/,
      `$1\n${importLine}\n`,
    );
  }
  if (!contents.includes("add(MulticaPushPackage())")) {
    contents = contents.replace(
      /(PackageList\(this\)\.packages\.apply\s*\{)/,
      `$1\n          add(MulticaPushPackage())`,
    );
  }
  return contents;
}

function renderKotlinSource(raw, pkg, scheme) {
  return raw.replace(/__PACKAGE__/g, pkg).replace(/__SCHEME__/g, scheme);
}

function withAndroidPushService(config) {
  const pkg = config.android?.package ?? "com.fronttechleo.multica";
  const scheme =
    typeof config.scheme === "string" && config.scheme.trim()
      ? config.scheme.trim()
      : "multica";

  config = withAndroidManifest(config, (c) => {
    c.modResults = addAndroidPushManifestEntries(c.modResults);
    return c;
  });

  config = withMainApplication(config, (c) => {
    c.modResults.contents = registerPushPackageInMainApplication(
      c.modResults.contents,
      pkg,
    );
    return c;
  });

  config = withDangerousMod(config, [
    "android",
    async (c) => {
      const projectRoot = c.modRequest.projectRoot;
      const androidRoot = c.modRequest.platformProjectRoot;
      const srcDir = path.join(projectRoot, "plugins", "android-push");
      const pkgPath = pkg.replace(/\./g, path.sep);
      const destJavaDir = path.join(
        androidRoot,
        "app",
        "src",
        "main",
        "java",
        pkgPath,
        "push",
      );
      fs.mkdirSync(destJavaDir, { recursive: true });

      for (const fileName of KOTLIN_FILES) {
        const raw = fs.readFileSync(path.join(srcDir, fileName), "utf8");
        const rendered = renderKotlinSource(raw, pkg, scheme);
        fs.writeFileSync(path.join(destJavaDir, fileName), rendered, "utf8");
      }

      const destDrawableDir = path.join(
        androidRoot,
        "app",
        "src",
        "main",
        "res",
        "drawable",
      );
      fs.mkdirSync(destDrawableDir, { recursive: true });
      fs.copyFileSync(
        path.join(srcDir, "ic_multica_notif.xml"),
        path.join(destDrawableDir, "ic_multica_notif.xml"),
      );
      return c;
    },
  ]);

  return config;
}

module.exports = withAndroidPushService;
module.exports.addAndroidPushManifestEntries = addAndroidPushManifestEntries;
module.exports.registerPushPackageInMainApplication =
  registerPushPackageInMainApplication;
module.exports.PUSH_PERMISSIONS = PUSH_PERMISSIONS;
module.exports.renderKotlinSource = renderKotlinSource;

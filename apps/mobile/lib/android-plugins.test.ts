// @vitest-environment node
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { pinFbjniInBuildGradle, FBJNI_VERSION } = require("../plugins/with-fbjni-pin") as {
  pinFbjniInBuildGradle: (contents: string) => string;
  FBJNI_VERSION: string;
};
const {
  addAndroidPushManifestEntries,
  registerPushPackageInMainApplication,
  renderKotlinSource,
  PUSH_PERMISSIONS,
} = require("../plugins/with-android-push-service") as {
  addAndroidPushManifestEntries: (manifest: Record<string, unknown>) => {
    manifest: {
      "uses-permission"?: Array<{ $: { "android:name": string } }>;
      application?: Array<{ service?: Array<{ $: Record<string, string> }> }>;
    };
  };
  registerPushPackageInMainApplication: (contents: string, pkg: string) => string;
  renderKotlinSource: (raw: string, pkg: string, scheme: string) => string;
  PUSH_PERMISSIONS: string[];
};

describe("with-fbjni-pin plugin", () => {
  it("appends fbjni resolutionStrategy once and stays idempotent", () => {
    const base = "dependencies {\n    implementation(\"com.facebook.react:react-android\")\n}\n";
    const once = pinFbjniInBuildGradle(base);
    expect(once).toContain(`com.facebook.fbjni:fbjni:${FBJNI_VERSION}`);
    expect(pinFbjniInBuildGradle(once)).toBe(once);
  });
});

describe("with-android-push-service plugin", () => {
  it("adds push permissions and foreground dataSync service idempotently", () => {
    const baseManifest = {
      manifest: {
        "uses-permission": [{ $: { "android:name": "android.permission.INTERNET" } }],
        application: [{ $: { "android:name": ".MainApplication" } }],
      },
    };
    const once = addAndroidPushManifestEntries(baseManifest);
    const permNames = once.manifest["uses-permission"]?.map((p) => p.$["android:name"]) ?? [];
    for (const perm of PUSH_PERMISSIONS) {
      expect(permNames).toContain(perm);
    }
    const services = once.manifest.application?.[0]?.service ?? [];
    expect(services).toHaveLength(1);
    expect(services[0]?.$).toMatchObject({
      "android:name": ".push.MulticaRealtimeService",
      "android:foregroundServiceType": "dataSync",
    });

    const twice = addAndroidPushManifestEntries(once);
    expect(twice.manifest["uses-permission"]).toHaveLength(1 + PUSH_PERMISSIONS.length);
    expect(twice.manifest.application?.[0]?.service).toHaveLength(1);
  });

  it("registers MulticaPushPackage in MainApplication idempotently", () => {
    const baseMain = [
      "package com.fronttechleo.multica",
      "",
      "class MainApplication : Application() {",
      "  val packages = PackageList(this).packages.apply {",
      "  }",
      "}",
    ].join("\n");

    const once = registerPushPackageInMainApplication(baseMain, "com.fronttechleo.multica");
    expect(once).toContain("import com.fronttechleo.multica.push.MulticaPushPackage");
    expect(once).toContain("add(MulticaPushPackage())");
    expect(registerPushPackageInMainApplication(once, "com.fronttechleo.multica")).toBe(once);
  });

  it("guards JSON string reads in MulticaRealtimeService against literal null values", () => {
    const kotlinSrc = readFileSync(
      join(__dirname, "..", "plugins", "android-push", "MulticaRealtimeService.kt"),
      "utf8",
    );
    const optStringMatches = kotlinSrc.match(/\.optString\(/g) ?? [];
    expect(optStringMatches.length).toBe(0);
    expect(kotlinSrc).toContain("private fun JSONObject.safeStr(");
  });

  it("renders package and deep-link scheme placeholders for co-installable variants", () => {
    const notifSrc = readFileSync(
      join(__dirname, "..", "plugins", "android-push", "NotificationHelper.kt"),
      "utf8",
    );
    const rendered = renderKotlinSource(notifSrc, "com.fronttechleo.multica.huya", "multica-huya");
    expect(rendered).toContain("package com.fronttechleo.multica.huya.push");
    expect(rendered).toContain('Uri.parse("multica-huya:///$clean")');
    expect(rendered).not.toContain("__PACKAGE__");
    expect(rendered).not.toContain("__SCHEME__");
  });
});

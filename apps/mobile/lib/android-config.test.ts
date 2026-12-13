// @vitest-environment node
import type { ConfigContext } from "expo/config";
import { afterEach, describe, expect, it, vi } from "vitest";
import createConfig from "../app.config";

afterEach(() => vi.unstubAllEnvs());

describe("Android configuration", () => {
  it.each([
    [undefined, "com.fronttechleo.multica.dev"],
    ["development", "com.fronttechleo.multica.dev"],
    ["staging", "com.fronttechleo.multica.staging"],
    ["production", "com.fronttechleo.multica"],
  ])("configures Android package and keyboard resize for %s", (env, expectedPkg) => {
    vi.stubEnv("APP_ENV", env);
    vi.stubEnv("EXPO_ANDROID_PACKAGE_DEV", undefined);
    vi.stubEnv("EXPO_ANDROID_PACKAGE_STAGING", undefined);
    vi.stubEnv("EXPO_ANDROID_PACKAGE_PROD", undefined);

    const config = createConfig({ config: {} } as ConfigContext);

    expect(config.android?.package).toBe(expectedPkg);
    expect(config.android?.softwareKeyboardLayoutMode).toBe("resize");
    expect(config.android?.adaptiveIcon).toMatchObject({
      foregroundImage: "./assets/icon.png",
      backgroundColor: "#ffffff",
    });
  });

  it("supports Android package override via EXPO_ANDROID_PACKAGE_PROD", () => {
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("EXPO_ANDROID_PACKAGE_PROD", "com.example.custom");

    const config = createConfig({ config: {} } as ConfigContext);

    expect(config.android?.package).toBe("com.example.custom");
    expect(config.plugins).toContain("./plugins/with-fbjni-pin");
  });
});

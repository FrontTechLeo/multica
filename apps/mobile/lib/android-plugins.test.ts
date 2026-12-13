// @vitest-environment node
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { pinFbjniInBuildGradle, FBJNI_VERSION } = require("../plugins/with-fbjni-pin") as {
  pinFbjniInBuildGradle: (contents: string) => string;
  FBJNI_VERSION: string;
};

describe("with-fbjni-pin plugin", () => {
  it("appends fbjni resolutionStrategy once and stays idempotent", () => {
    const base = "dependencies {\n    implementation(\"com.facebook.react:react-android\")\n}\n";
    const once = pinFbjniInBuildGradle(base);
    expect(once).toContain(`com.facebook.fbjni:fbjni:${FBJNI_VERSION}`);
    expect(pinFbjniInBuildGradle(once)).toBe(once);
  });
});

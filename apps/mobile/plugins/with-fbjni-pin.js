/**
 * Expo config plugin: pin `com.facebook.fbjni:fbjni` to the version shipped by
 * React Native (0.7.0 in react-native/gradle/libs.versions.toml).
 *
 * `react-native-shiki-engine` declares `implementation "com.facebook.fbjni:fbjni:+"`,
 * which otherwise resolves to newer fbjni releases linked against an incompatible
 * `libc++_shared.so` and crashes at startup with `SoLoaderDSONotFoundError`.
 */
const { withAppBuildGradle } = require("expo/config-plugins");

const FBJNI_VERSION = "0.7.0";
const MARKER = "// adr-fbjni-pin";

const BLOCK = `
${MARKER}: pin fbjni to the React Native version (react-native-shiki-engine requests fbjni:+)
configurations.all {
    resolutionStrategy.force "com.facebook.fbjni:fbjni:${FBJNI_VERSION}"
}
`;

function pinFbjniInBuildGradle(contents) {
  if (contents.includes(MARKER)) return contents;
  return `${contents}${BLOCK}`;
}

function withFbjniPin(config) {
  return withAppBuildGradle(config, (c) => {
    c.modResults.contents = pinFbjniInBuildGradle(c.modResults.contents);
    return c;
  });
}

module.exports = withFbjniPin;
module.exports.pinFbjniInBuildGradle = pinFbjniInBuildGradle;
module.exports.FBJNI_VERSION = FBJNI_VERSION;

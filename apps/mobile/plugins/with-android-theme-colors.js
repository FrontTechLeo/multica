/**
 * Expo config plugin: set Android colorAccent to Multica's brand blue
 * (THEME.light.brand, hsl(225 71% 58%) = #486ee0) so native dialogs like the
 * date picker match the app's brand styling instead of AppCompat default teal.
 */
const {
  AndroidConfig,
  withAndroidColors,
  withAndroidStyles,
} = require("expo/config-plugins");

const BRAND_ACCENT = "#486ee0";

function withAndroidThemeColors(config) {
  config = withAndroidColors(config, (c) => {
    c.modResults = AndroidConfig.Colors.assignColorValue(c.modResults, {
      name: "colorAccent",
      value: BRAND_ACCENT,
    });
    return c;
  });
  config = withAndroidStyles(config, (c) => {
    c.modResults = AndroidConfig.Styles.assignStylesValue(c.modResults, {
      add: true,
      name: "colorAccent",
      value: "@color/colorAccent",
      parent: AndroidConfig.Styles.getAppThemeGroup(),
    });
    return c;
  });
  return config;
}

module.exports = withAndroidThemeColors;

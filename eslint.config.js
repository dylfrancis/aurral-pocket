// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");
const eslintPluginPrettierRecommended = require("eslint-plugin-prettier/recommended");
module.exports = defineConfig([
  expoConfig,
  eslintPluginPrettierRecommended,
  {
    ignores: [
      "dist/*",
      ".expo/**",
      "ios/**",
      "android/**",
      "node_modules/**",
      // Upstream's code in upstream's style, so its updates merge cleanly
      "modules/react-native-nitro-player/**",
    ],
  },
  {
    files: ["app/**/*", "components/**/*", "hooks/**/*"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          name: "expo-router/react-navigation",
          importNames: ["useHeaderHeight"],
          message:
            'It starts as a guess, so a page laid out with it jumps. Use contentInsetAdjustmentBehavior="automatic", with useDetailScroll or useScrollHeaderHeight for scroll offsets.',
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "JSXMemberExpression[object.name='Stack'][property.name='SearchBar']",
          message:
            "Declare the bar with layoutSearchBar in the route's layout and render HeaderSearchBar, so the page doesn't jump when the bar joins the header.",
        },
      ],
    },
  },
  {
    files: ["__tests__/**/*"],
    rules: {
      "import/first": "off",
      "@typescript-eslint/no-require-imports": "off",
    },
  },
]);

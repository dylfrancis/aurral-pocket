/* global __dirname */
// Extends the static app.json. Expo loads app.json and passes it here as
// `config`, with .env / .env.local already merged into process.env.
//
// Shazam (Android) needs a developer token. In CI/EAS we inject a pre-minted
// SHAZAM_DEVELOPER_TOKEN; locally you just provide the minting inputs in
// .env.local (SHAZAM_KEY_ID, SHAZAM_TEAM_ID, SHAZAM_PRIVATE_KEY_PATH) and the
// token is minted here at config time. The .p8 never lands in the repo/binary.
// iOS ignores the token (catalog access rides the app entitlement).
const fs = require("fs");
const path = require("path");
const { mintFromEnv } = require("./scripts/shazam-token.cjs");

// Single source of truth for the Aurral release pocket is built against, shared
// with the API contract workflow so CI and the About screen cannot disagree.
function readPinnedAurralVersion() {
  try {
    return fs
      .readFileSync(path.resolve(__dirname, ".aurral-version"), "utf8")
      .trim();
  } catch (err) {
    console.warn(`Pinned Aurral version unavailable: ${err.message}`);
    return null;
  }
}

function resolveShazamToken() {
  try {
    // Resolve a relative .p8 path against the project root, since the native
    // build evaluates this config from a different working directory than the
    // CLI — a relative path would otherwise fail to read during the build.
    const keyPath = process.env.SHAZAM_PRIVATE_KEY_PATH;
    if (keyPath && !path.isAbsolute(keyPath)) {
      process.env.SHAZAM_PRIVATE_KEY_PATH = path.resolve(__dirname, keyPath);
    }
    return mintFromEnv();
  } catch (err) {
    console.warn(`Shazam token unavailable: ${err.message}`);
    return null;
  }
}

// Store builds run in .github/workflows/store-release.yml, which gives each one
// its own BUILD_NUMBER. Without it a store build would carry build number 1,
// which Play rejects, as Apple does after a version's first build. So it fails
// here instead of at the upload.
function applyBuildNumber(config) {
  const buildNumber = process.env.BUILD_NUMBER;
  if (!buildNumber) {
    if (process.env.EAS_BUILD_PROFILE === "production") {
      throw new Error(
        "The production profile needs BUILD_NUMBER, which the Store Release workflow sets",
      );
    }
    return;
  }
  if (!/^[1-9]\d*$/.test(buildNumber)) {
    throw new Error(
      `BUILD_NUMBER must be a positive integer, not "${buildNumber}"`,
    );
  }
  config.ios = { ...config.ios, buildNumber };
  config.android = { ...config.android, versionCode: Number(buildNumber) };
}

module.exports = ({ config }) => {
  // Nightly builds pass APP_VERSION, such as "0.19.0-nightly.20261204", since
  // app.json still holds the last release. iOS CFBundleShortVersionString only
  // accepts one-to-three dot-separated integers, so strip the suffix for the
  // native marketing version. The full string is preserved in
  // `extra.fullVersion` so the About screen can still show "-nightly".
  const fullVersion = process.env.APP_VERSION || config.version;
  if (typeof fullVersion === "string") {
    config.version = fullVersion.split("-")[0];
  }
  // Android's version name takes any string, so a nightly keeps its full
  // version there. Obtainium compares it with the nightly's GitHub release tag
  // (v0.19.0-nightly.20261204) to tell whether that APK is installed.
  if (process.env.APP_VERSION) {
    config.android = { ...config.android, version: process.env.APP_VERSION };
  }
  applyBuildNumber(config);
  const plist = config.ios.infoPlist;
  plist.NSBonjourServices = [
    ...new Set([
      ...(plist.NSBonjourServices ?? []),
      ...require("./modules/cast-devices/bonjour.json"),
    ]),
  ];
  // Only enable SSDP in builds signed with Apple's multicast capability.
  if (process.env.IOS_DLNA_DISCOVERY === "1") {
    config.ios.entitlements = {
      ...config.ios.entitlements,
      "com.apple.developer.networking.multicast": true,
    };
  }

  config.extra = {
    ...(config.extra ?? {}),
    iosDlnaDiscovery: process.env.IOS_DLNA_DISCOVERY === "1",
    fullVersion,
    aurralVersion: readPinnedAurralVersion(),
    shazamDeveloperToken: resolveShazamToken(),
  };
  return config;
};

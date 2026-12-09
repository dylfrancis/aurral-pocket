const {
  AndroidConfig,
  withAndroidManifest,
  withInfoPlist,
  createRunOncePlugin,
} = require("expo/config-plugins");

const { discordAppId } = require("./app-id.json");
const pkg = require("./package.json");

/**
 * - the URL scheme Discord returns to after sign-in;
 * - the `discord` query scheme, without which the SDK can't tell the Discord
 *   app is installed and signs in through a web page instead.
 */
function addDiscordKeys(infoPlist) {
  const scheme = `discord-${discordAppId}`;
  const urlTypes = infoPlist.CFBundleURLTypes ?? [];
  const queried = infoPlist.LSApplicationQueriesSchemes ?? [];
  return {
    ...infoPlist,
    CFBundleURLTypes: urlTypes.some((type) =>
      type.CFBundleURLSchemes?.includes(scheme),
    )
      ? urlTypes
      : [...urlTypes, { CFBundleURLSchemes: [scheme] }],
    LSApplicationQueriesSchemes: queried.includes("discord")
      ? queried
      : [...queried, "discord"],
  };
}

/**
 * What Discord's Android SDK brings for voice chat and its own sign-in, which
 * Android never uses: it only hands the song to the Discord app. Left in, Play
 * asks why a music player wants a microphone service and Bluetooth. Pocket
 * declares the microphone (Shazam) and media playback itself.
 */
const UNUSED_PERMISSIONS = [
  "android.permission.FOREGROUND_SERVICE_MICROPHONE",
  "android.permission.MODIFY_AUDIO_SETTINGS",
  "android.permission.BLUETOOTH",
  "android.permission.BLUETOOTH_CONNECT",
];
const UNUSED_COMPONENTS = {
  service: "com.discord.socialsdk.ForegroundService",
  activity: "com.discord.socialsdk.AuthenticationActivity",
};

function removeUnusedSdkParts(androidManifest) {
  AndroidConfig.Manifest.ensureToolsAvailable(androidManifest);
  const { manifest } = androidManifest;
  const permissions = manifest["uses-permission"] ?? [];
  for (const name of UNUSED_PERMISSIONS) {
    if (!permissions.some((p) => p.$["android:name"] === name)) {
      permissions.push({
        $: { "android:name": name, "tools:node": "remove" },
      });
    }
  }
  manifest["uses-permission"] = permissions;

  const application = manifest.application[0];
  for (const [tag, name] of Object.entries(UNUSED_COMPONENTS)) {
    const components = application[tag] ?? [];
    if (!components.some((c) => c.$["android:name"] === name)) {
      components.push({ $: { "android:name": name, "tools:node": "remove" } });
    }
    application[tag] = components;
  }
  return androidManifest;
}

const withDiscord = (config) => {
  config = withInfoPlist(config, (cfg) => {
    cfg.modResults = addDiscordKeys(cfg.modResults);
    return cfg;
  });
  return withAndroidManifest(config, (cfg) => {
    cfg.modResults = removeUnusedSdkParts(cfg.modResults);
    return cfg;
  });
};

module.exports = createRunOncePlugin(withDiscord, pkg.name, pkg.version);
module.exports.addDiscordKeys = addDiscordKeys;
module.exports.removeUnusedSdkParts = removeUnusedSdkParts;

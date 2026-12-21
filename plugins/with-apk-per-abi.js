const {
  withAppBuildGradle,
  createRunOncePlugin,
} = require("expo/config-plugins");
const {
  mergeContents,
} = require("@expo/config-plugins/build/utils/generateCode");

/**
 * Makes one release APK per ABI instead of a universal one, for the APKs on
 * GitHub. A universal APK carries native code for all four ABIs, so a phone
 * downloads about 180 MB it never loads.
 *
 * Only builds given -PapkPerAbi=true split. That's the production profile in
 * eas.json, so local builds keep their single APK. Gradle ignores splits for
 * the app bundle. React Native drops ndk.abiFilters once splits are on,
 * though, so the bundle then takes every ABI its libraries ship. Today that's
 * the same four.
 */

const SPLITS = `    // ABIs follow reactNativeArchitectures, so a build for one device makes one APK.
    if (findProperty("apkPerAbi")?.toBoolean()) {
        splits {
            abi {
                enable true
                reset()
                include(*findProperty("reactNativeArchitectures").split(","))
            }
        }
    }`;

function addApkPerAbiSplits(buildGradle) {
  return mergeContents({
    src: buildGradle,
    newSrc: SPLITS,
    tag: "aurral-apk-per-abi",
    anchor: /^android \{$/,
    offset: 1,
    comment: "//",
  }).contents;
}

const withApkPerAbi = (config) =>
  withAppBuildGradle(config, (cfg) => {
    cfg.modResults.contents = addApkPerAbiSplits(cfg.modResults.contents);
    return cfg;
  });

module.exports = createRunOncePlugin(
  withApkPerAbi,
  "with-apk-per-abi",
  "1.0.0",
);

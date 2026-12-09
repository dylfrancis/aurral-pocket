const {
  addDiscordKeys,
  removeUnusedSdkParts,
} = require("@/modules/discord/app.plugin");

describe("addDiscordKeys", () => {
  it("adds Discord's return scheme beside the app's own", () => {
    const plist = addDiscordKeys({
      CFBundleURLTypes: [{ CFBundleURLSchemes: ["aurralpocket"] }],
    });

    expect(plist.CFBundleURLTypes).toEqual([
      { CFBundleURLSchemes: ["aurralpocket"] },
      { CFBundleURLSchemes: ["discord-1570436651749085264"] },
    ]);
    expect(plist.LSApplicationQueriesSchemes).toEqual(["discord"]);
  });

  it("adds nothing twice when the plugin runs again", () => {
    const once = addDiscordKeys({});

    expect(addDiscordKeys(once)).toEqual(once);
  });
});

describe("removeUnusedSdkParts", () => {
  function manifest() {
    return {
      manifest: {
        $: { "xmlns:android": "http://schemas.android.com/apk/res/android" },
        "uses-permission": [
          { $: { "android:name": "android.permission.RECORD_AUDIO" } },
        ],
        application: [{ $: { "android:name": ".MainApplication" } }],
      },
    };
  }

  // Play asks why a music player wants a microphone service or Bluetooth, and
  // none of it is used: the song goes through the Discord app.
  it("drops the SDK's voice and sign-in parts, and keeps the app's microphone", () => {
    const { manifest: result } = removeUnusedSdkParts(manifest());

    const removed = (list: { $: Record<string, string> }[]) =>
      list
        .filter((item) => item.$["tools:node"] === "remove")
        .map((item) => item.$["android:name"]);
    expect(removed(result["uses-permission"])).toEqual([
      "android.permission.FOREGROUND_SERVICE_MICROPHONE",
      "android.permission.MODIFY_AUDIO_SETTINGS",
      "android.permission.BLUETOOTH",
      "android.permission.BLUETOOTH_CONNECT",
    ]);
    expect(removed(result.application[0].service)).toEqual([
      "com.discord.socialsdk.ForegroundService",
    ]);
    expect(removed(result.application[0].activity)).toEqual([
      "com.discord.socialsdk.AuthenticationActivity",
    ]);
    expect(result["uses-permission"][0].$).toEqual({
      "android:name": "android.permission.RECORD_AUDIO",
    });
    expect(result.$["xmlns:tools"]).toBe("http://schemas.android.com/tools");
  });

  it("adds nothing twice when the plugin runs again", () => {
    const once = removeUnusedSdkParts(manifest());

    expect(removeUnusedSdkParts(structuredClone(once))).toEqual(once);
  });
});

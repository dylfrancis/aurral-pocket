# Called by name from discord_bridge.cpp.
-keep class expo.modules.discord.DiscordBridge {
  public static void onShown(long, java.lang.String);
  native <methods>;
}

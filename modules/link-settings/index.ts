import { requireOptionalNativeModule } from "expo-modules-core";

/** A site's state under App info › Open by default. */
export type LinkState = "none" | "selected" | "verified";

export type LinkStates = {
  /** Off when "Open supported links" is off: then no site opens Pocket. */
  allowed: boolean;
  /** Each site Pocket's link filters name, by host. */
  hosts: Record<string, LinkState>;
};

export type LinkSettingsModule = {
  /** Null before Android 12, which asks which app to use instead. */
  getLinkStates(): LinkStates | null;
  openByDefaultSettings(): void;
  /** Takes an opened link off the intent that opened Pocket, if it's there. */
  consumeLaunchLink(url: string): void;
};

/** Android only. Null on iOS, the web and Expo Go. */
const LinkSettings =
  requireOptionalNativeModule<LinkSettingsModule>("LinkSettings");

export default LinkSettings;

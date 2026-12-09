import {
  requireOptionalNativeModule,
  type EventSubscription,
} from "expo-modules-core";
import { discordAppId } from "./app-id.json";

export type DiscordTokens = {
  accessToken: string;
  refreshToken: string;
  /** Seconds. */
  expiresIn: number;
};

export type DiscordSong = {
  title: string;
  artist?: string;
  album?: string;
  /** Public, since Discord fetches it. */
  coverUrl?: string;
  /** Opens the song on aurral.org, for the people who see the status. */
  buttonUrl?: string;
  startMs: number;
  /** Zero while the length isn't known. */
  endMs: number;
};

/** The SDK's own name for its connection, such as "Ready". */
export type DiscordStatus = { status: string; error: string | null };

type DiscordNativeModule = {
  /** False in a build without Discord's SDK. */
  isAvailable: boolean;
  /**
   * True on iOS, where Aurral signs in to Discord and connects itself. Android
   * hands the song to the Discord app instead, with no sign-in.
   */
  needsSignIn: boolean;
  /** iOS only. */
  authorize(appId: string): Promise<DiscordTokens>;
  /** iOS only. */
  refresh(appId: string, refreshToken: string): Promise<DiscordTokens>;
  /** iOS only. */
  revoke(appId: string, token: string): Promise<void>;
  /** iOS only. */
  connect(accessToken: string): Promise<void>;
  /** Android only. */
  isDiscordInstalled(): Promise<boolean>;
  disconnect(): Promise<void>;
  show(appId: string, song: DiscordSong): Promise<void>;
  clear(): Promise<void>;
  addListener(
    event: "onStatus",
    listener: (event: DiscordStatus) => void,
  ): EventSubscription;
};

/** Null on web and in Expo Go. */
const Discord = requireOptionalNativeModule<DiscordNativeModule>("Discord");

export const isDiscordAvailable = Discord?.isAvailable === true;

export const discordNeedsSignIn = Discord?.needsSignIn === true;

const REDIRECT_PREFIX = `discord-${discordAppId}:`;

export function isDiscordRedirectUrl(url: string): boolean {
  return url.startsWith(REDIRECT_PREFIX);
}

function required(): DiscordNativeModule {
  if (!Discord || !isDiscordAvailable) {
    throw new Error("Discord isn't available on this device.");
  }
  return Discord;
}

/** Opens the Discord app, or a web page without it, to ask for permission. */
export async function authorizeDiscord(): Promise<DiscordTokens> {
  return required().authorize(discordAppId);
}

/** The old tokens stop working, so save the new ones. */
export async function refreshDiscord(
  refreshToken: string,
): Promise<DiscordTokens> {
  return required().refresh(discordAppId, refreshToken);
}

export async function revokeDiscord(token: string): Promise<void> {
  return required().revoke(discordAppId, token);
}

/** Android: whether the Discord app the song goes through is there. */
export async function isDiscordAppInstalled(): Promise<boolean> {
  return required().isDiscordInstalled();
}

/** Resolves before the connection is up, which arrives as the "Ready" status. */
export async function connectDiscord(accessToken: string): Promise<void> {
  return required().connect(accessToken);
}

export async function disconnectDiscord(): Promise<void> {
  return required().disconnect();
}

export async function showOnDiscord(song: DiscordSong): Promise<void> {
  return required().show(discordAppId, song);
}

/** On iOS, keeps the app awake for 10 seconds, so a locked phone still sends it. */
export async function clearDiscord(): Promise<void> {
  return required().clear();
}

export function addDiscordStatusListener(
  listener: (status: DiscordStatus) => void,
): EventSubscription | null {
  return isDiscordAvailable && discordNeedsSignIn && Discord
    ? Discord.addListener("onStatus", listener)
    : null;
}

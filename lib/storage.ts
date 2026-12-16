import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  activeAccountId,
  activeServerId,
  scopedName,
} from "@/lib/account-scope";
import {
  CAST_LOCAL_ADDRESS_KEY,
  forgetCastLocalAddress,
} from "@/lib/cast-local-address";
import { forgetPlaylistPlays, PLAYLIST_PLAYS_KEY } from "@/lib/playlist-plays";
import { forgetShazamHistory, SHAZAM_HISTORY_KEY } from "@/lib/shazam/history";
import type { ThemePreference } from "@/lib/types/theme";
import { DATE_TIME_FORMATS } from "@/lib/types/date-time";
import type { DateTimeFormat } from "@/lib/types/date-time";
import type { TailscaleSettings } from "@/lib/types/tailscale";
import type { ClientCertificate } from "@/modules/tailscale/client-certificates";

const THEME_PREFERENCES: readonly ThemePreference[] = [
  "system",
  "light",
  "dark",
];

/** Readable in the background once unlocked, and never moved to another phone. */
const THIS_DEVICE: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

/**
 * Readable on a locked phone once unlocked since it started, as Siri and a
 * silent sign-in during background playback need. Still moves to a new phone
 * with a backup, as the keychain's default does.
 */
const WHILE_LOCKED: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
};

/** The keychain's default: readable only while the phone is unlocked. */
const UNLOCKED: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED,
};

/** After this long unopened, the app forgets every account. */
export const INACTIVITY_RESET_MS = 30 * 24 * 60 * 60 * 1000;

const KEYS = {
  SERVER_URL: "server_url",
  THEME_PREFERENCE: "theme_preference",
  AUTH_TOKEN: "auth_token",
  USER: "user_json",
  SAVED_USERNAME: "saved_username",
  SAVED_PASSWORD: "saved_password",
  REMEMBER_CREDENTIALS: "remember_credentials",
  USE_BIOMETRICS: "use_biometrics",
  EXPIRES_AT: "token_expires_at",
  LAST_ACTIVE_AT: "last_active_at",
  VIEW_MODES: "view_modes",
  ALBUM_GROUPS_VIEW: "album_groups_view",
  LIBRARY_VIEWS: "library_views",
  OIDC_SESSION: "oidc_session",
  OIDC_LOGOUT_URL: "oidc_logout_url",
  PLAYBACK_QUEUE: "playback_queue",
  QUEUE_SYNC: "queue_sync",
  PLAYER_DEVICE: "player_device",
  PLAY_EVENT_OUTBOX: "play_event_outbox",
  SAVED_OFFLINE: "saved_offline",
  AUDIO_CACHE: "audio_cache",
  PLAYBACK_SETTINGS: "playback_settings",
  ACCOUNT_THEME: "account_theme",
  ACCOUNT_PLAYBACK: "account_playback",
  DATE_TIME_FORMAT: "date_time_format",
  CUSTOM_HEADERS: "custom_headers",
  TAILSCALE: "tailscale",
  CLIENT_CERTIFICATE: "client_certificate",
  DISCORD_LINK: "discord_link",
  ACCOUNTS: "accounts",
} as const;

function accountKey(key: string, account = activeAccountId()): string {
  return scopedName(key, account);
}

/** Never an account's id, which are numbers. */
export const SHARED_DISCORD_SLOT = "shared";

function discordKey(slot: string): string {
  return slot === SHARED_DISCORD_SLOT
    ? `${KEYS.DISCORD_LINK}_shared`
    : accountKey(KEYS.DISCORD_LINK, slot);
}

/** What signs an account in, kept in the keychain. */
const SECURE_SESSION_KEYS = [
  KEYS.AUTH_TOKEN,
  KEYS.USER,
  KEYS.EXPIRES_AT,
  KEYS.SAVED_USERNAME,
  KEYS.SAVED_PASSWORD,
  KEYS.REMEMBER_CREDENTIALS,
  KEYS.USE_BIOMETRICS,
];

/** What goes with the session at sign-out, beside the keychain's. */
const APP_SESSION_KEYS = [
  KEYS.OIDC_SESSION,
  KEYS.OIDC_LOGOUT_URL,
  KEYS.PLAYBACK_QUEUE,
  KEYS.QUEUE_SYNC,
];

/** Read by hooks/search/use-recent-searches.ts. */
export const RECENT_SEARCHES_KEY = "recent_searches";

/**
 * What goes with the account: its server and its local address for Cast, its
 * searches, its playlist plays, its Shazam history and its settings.
 */
const APP_ACCOUNT_KEYS = [
  KEYS.ACCOUNT_THEME,
  KEYS.ACCOUNT_PLAYBACK,
  RECENT_SEARCHES_KEY,
  PLAYLIST_PLAYS_KEY,
  SHAZAM_HISTORY_KEY,
  KEYS.SERVER_URL,
  CAST_LOCAL_ADDRESS_KEY,
  KEYS.TAILSCALE,
  KEYS.CLIENT_CERTIFICATE,
  KEYS.DATE_TIME_FORMAT,
];

async function readTheme(key: string): Promise<ThemePreference | null> {
  try {
    const value = await AsyncStorage.getItem(key);
    return THEME_PREFERENCES.find((preference) => preference === value) ?? null;
  } catch {
    return null;
  }
}

async function deleteSecureKeys(
  keys: readonly string[],
  account: string,
): Promise<void> {
  await Promise.allSettled(
    keys.map(async (key) =>
      SecureStore.deleteItemAsync(accountKey(key, account)),
    ),
  );
}

async function deleteAppKeys(
  keys: readonly string[],
  account: string,
): Promise<void> {
  await Promise.allSettled(
    keys.map(async (key) => AsyncStorage.removeItem(accountKey(key, account))),
  );
}

export const SecureStorage = {
  /** Signs the account out on the phone, saved password included. */
  async deleteSession(account = activeAccountId()): Promise<void> {
    await deleteSecureKeys(SECURE_SESSION_KEYS, account);
  },

  async deleteAccount(account = activeAccountId()): Promise<void> {
    await deleteSecureKeys(
      [...SECURE_SESSION_KEYS, KEYS.CUSTOM_HEADERS],
      account,
    );
  },

  /**
   * A Discord link, as JSON, for an account's id, or `SHARED_DISCORD_SLOT`
   * while Sync Settings is on.
   */
  async getDiscordLink(slot: string): Promise<string | null> {
    try {
      return await SecureStore.getItemAsync(discordKey(slot), THIS_DEVICE);
    } catch {
      return null;
    }
  },

  async setDiscordLink(slot: string, link: string): Promise<void> {
    await SecureStore.setItemAsync(discordKey(slot), link, THIS_DEVICE);
  },

  async deleteDiscordLink(slot: string): Promise<void> {
    try {
      await SecureStore.deleteItemAsync(discordKey(slot));
    } catch {}
  },

  async getToken(account = activeAccountId()): Promise<string | null> {
    try {
      return await SecureStore.getItemAsync(
        accountKey(KEYS.AUTH_TOKEN, account),
      );
    } catch {
      return null;
    }
  },

  async setToken(token: string): Promise<void> {
    try {
      await SecureStore.setItemAsync(
        accountKey(KEYS.AUTH_TOKEN),
        token,
        WHILE_LOCKED,
      );
    } catch {}
  },

  async deleteToken(): Promise<void> {
    try {
      await SecureStore.deleteItemAsync(accountKey(KEYS.AUTH_TOKEN));
    } catch {}
  },

  async getUser(account = activeAccountId()): Promise<string | null> {
    try {
      return await SecureStore.getItemAsync(accountKey(KEYS.USER, account));
    } catch {
      return null;
    }
  },

  async setUser(userJson: string): Promise<void> {
    try {
      await SecureStore.setItemAsync(
        accountKey(KEYS.USER),
        userJson,
        WHILE_LOCKED,
      );
    } catch {}
  },

  async deleteUser(): Promise<void> {
    try {
      await SecureStore.deleteItemAsync(accountKey(KEYS.USER));
    } catch {}
  },

  async getExpiresAt(): Promise<number | null> {
    try {
      const val = await SecureStore.getItemAsync(accountKey(KEYS.EXPIRES_AT));
      return val ? Number(val) : null;
    } catch {
      return null;
    }
  },

  async setExpiresAt(ms: number): Promise<void> {
    try {
      await SecureStore.setItemAsync(
        accountKey(KEYS.EXPIRES_AT),
        String(ms),
        WHILE_LOCKED,
      );
    } catch {}
  },

  async deleteExpiresAt(): Promise<void> {
    try {
      await SecureStore.deleteItemAsync(accountKey(KEYS.EXPIRES_AT));
    } catch {}
  },

  async getLastActiveAt(): Promise<number | null> {
    try {
      const val = await SecureStore.getItemAsync(KEYS.LAST_ACTIVE_AT);
      return val ? Number(val) : null;
    } catch {
      return null;
    }
  },

  async setLastActiveAt(ms: number): Promise<void> {
    try {
      // Siri checks it, as the 30-day reset does, on a locked phone.
      await SecureStore.setItemAsync(
        KEYS.LAST_ACTIVE_AT,
        String(ms),
        WHILE_LOCKED,
      );
    } catch {}
  },

  async deleteLastActiveAt(): Promise<void> {
    try {
      await SecureStore.deleteItemAsync(KEYS.LAST_ACTIVE_AT);
    } catch {}
  },

  async getCredentials(): Promise<{
    username: string;
    password: string;
  } | null> {
    try {
      const [username, password] = await Promise.all([
        SecureStore.getItemAsync(accountKey(KEYS.SAVED_USERNAME)),
        SecureStore.getItemAsync(accountKey(KEYS.SAVED_PASSWORD)),
      ]);
      if (username && password) return { username, password };
      return null;
    } catch {
      return null;
    }
  },

  /**
   * Remember me signs in with these when a session runs out, which can happen
   * on a locked phone playing music. Face ID alone needs the phone in hand, so
   * its saved password stays readable only while the phone is unlocked.
   */
  async setCredentials(
    username: string,
    password: string,
    { whileLocked }: { whileLocked: boolean },
  ): Promise<void> {
    const options = whileLocked ? WHILE_LOCKED : UNLOCKED;
    try {
      await Promise.all([
        SecureStore.setItemAsync(
          accountKey(KEYS.SAVED_USERNAME),
          username,
          options,
        ),
        SecureStore.setItemAsync(
          accountKey(KEYS.SAVED_PASSWORD),
          password,
          options,
        ),
      ]);
    } catch {}
  },

  async deleteCredentials(account = activeAccountId()): Promise<void> {
    try {
      await Promise.all([
        SecureStore.deleteItemAsync(accountKey(KEYS.SAVED_USERNAME, account)),
        SecureStore.deleteItemAsync(accountKey(KEYS.SAVED_PASSWORD, account)),
      ]);
    } catch {}
  },

  async getRememberCredentials(account = activeAccountId()): Promise<boolean> {
    try {
      return (
        (await SecureStore.getItemAsync(
          accountKey(KEYS.REMEMBER_CREDENTIALS, account),
        )) === "true"
      );
    } catch {
      return false;
    }
  },

  async setRememberCredentials(
    value: boolean,
    account = activeAccountId(),
  ): Promise<void> {
    try {
      await SecureStore.setItemAsync(
        accountKey(KEYS.REMEMBER_CREDENTIALS, account),
        String(value),
        WHILE_LOCKED,
      );
    } catch {}
  },

  async deleteRememberCredentials(): Promise<void> {
    try {
      await SecureStore.deleteItemAsync(accountKey(KEYS.REMEMBER_CREDENTIALS));
    } catch {}
  },

  async getUseBiometrics(account = activeAccountId()): Promise<boolean> {
    try {
      return (
        (await SecureStore.getItemAsync(
          accountKey(KEYS.USE_BIOMETRICS, account),
        )) === "true"
      );
    } catch {
      return false;
    }
  },

  async setUseBiometrics(
    value: boolean,
    account = activeAccountId(),
  ): Promise<void> {
    try {
      await SecureStore.setItemAsync(
        accountKey(KEYS.USE_BIOMETRICS, account),
        String(value),
        WHILE_LOCKED,
      );
    } catch {}
  },

  async deleteUseBiometrics(): Promise<void> {
    try {
      await SecureStore.deleteItemAsync(accountKey(KEYS.USE_BIOMETRICS));
    } catch {}
  },

  /** Kept here, not in AsyncStorage, because a proxy header is often a secret. */
  /**
   * The name other clients see this phone's queue saved under. Kept to this
   * device: a backup restored onto a new phone would otherwise give two phones
   * one name, and each would take the other's saves for its own.
   */
  async getPlayerDevice(): Promise<string | null> {
    try {
      return await SecureStore.getItemAsync(KEYS.PLAYER_DEVICE, THIS_DEVICE);
    } catch {
      return null;
    }
  },

  async setPlayerDevice(name: string): Promise<void> {
    try {
      await SecureStore.setItemAsync(KEYS.PLAYER_DEVICE, name, THIS_DEVICE);
    } catch {}
  },

  async getCustomHeaders(
    account = activeAccountId(),
  ): Promise<Record<string, string>> {
    try {
      const raw = await SecureStore.getItemAsync(
        accountKey(KEYS.CUSTOM_HEADERS, account),
      );
      if (!raw) return {};
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return {};
      }
      return Object.fromEntries(
        Object.entries(parsed).filter(
          (entry): entry is [string, string] => typeof entry[1] === "string",
        ),
      );
    } catch {
      return {};
    }
  },

  async setCustomHeaders(
    headers: Record<string, string>,
    account = activeAccountId(),
  ): Promise<void> {
    try {
      if (Object.keys(headers).length === 0) {
        await SecureStore.deleteItemAsync(
          accountKey(KEYS.CUSTOM_HEADERS, account),
        );
        return;
      }
      await SecureStore.setItemAsync(
        accountKey(KEYS.CUSTOM_HEADERS, account),
        JSON.stringify(headers),
        WHILE_LOCKED,
      );
    } catch {}
  },

  async deleteCustomHeaders(): Promise<void> {
    try {
      await SecureStore.deleteItemAsync(accountKey(KEYS.CUSTOM_HEADERS));
    } catch {}
  },
};

export const AppStorage = {
  /** The accounts on this phone. Their shape lives in lib/accounts.ts. */
  async getAccounts(): Promise<string | null> {
    try {
      return await AsyncStorage.getItem(KEYS.ACCOUNTS);
    } catch {
      return null;
    }
  },

  async setAccounts(json: string): Promise<void> {
    try {
      await AsyncStorage.setItem(KEYS.ACCOUNTS, json);
    } catch {}
  },

  /** Its SSO marks and its queue. SecureStorage has the rest of a session. */
  async deleteSession(account = activeAccountId()): Promise<void> {
    await deleteAppKeys(APP_SESSION_KEYS, account);
  },

  async deleteAccount(account = activeAccountId()): Promise<void> {
    await deleteAppKeys([...APP_SESSION_KEYS, ...APP_ACCOUNT_KEYS], account);
    forgetPlaylistPlays(account);
    forgetShazamHistory(account);
    forgetCastLocalAddress(account);
  },

  async getServerUrl(account = activeAccountId()): Promise<string | null> {
    try {
      return await AsyncStorage.getItem(accountKey(KEYS.SERVER_URL, account));
    } catch {
      return null;
    }
  },

  async setServerUrl(url: string, account = activeAccountId()): Promise<void> {
    try {
      await AsyncStorage.setItem(accountKey(KEYS.SERVER_URL, account), url);
    } catch {}
  },

  async deleteServerUrl(): Promise<void> {
    try {
      await AsyncStorage.removeItem(accountKey(KEYS.SERVER_URL));
    } catch {}
  },

  /** Null when the server is reached directly. */
  async getTailscale(
    account = activeAccountId(),
  ): Promise<TailscaleSettings | null> {
    try {
      const raw = await AsyncStorage.getItem(
        accountKey(KEYS.TAILSCALE, account),
      );
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== "object" || parsed === null) return null;
      const { controlURL, node } = parsed as Record<string, unknown>;
      return {
        ...(typeof controlURL === "string" && controlURL ? { controlURL } : {}),
        ...(typeof node === "string" && node ? { node } : {}),
      };
    } catch {
      return null;
    }
  },

  async setTailscale(
    settings: TailscaleSettings,
    account = activeAccountId(),
  ): Promise<void> {
    try {
      await AsyncStorage.setItem(
        accountKey(KEYS.TAILSCALE, account),
        JSON.stringify(settings),
      );
    } catch {}
  },

  async deleteTailscale(account = activeAccountId()): Promise<void> {
    try {
      await AsyncStorage.removeItem(accountKey(KEYS.TAILSCALE, account));
    } catch {}
  },

  /**
   * Null when the server asks for none. Only what names it: the keychain, or
   * Android's key store, keeps the certificate itself.
   */
  async getClientCertificate(
    account = activeAccountId(),
  ): Promise<ClientCertificate | null> {
    try {
      const raw = await AsyncStorage.getItem(
        accountKey(KEYS.CLIENT_CERTIFICATE, account),
      );
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== "object" || parsed === null) return null;
      const { id, name, expiresAt } = parsed as Record<string, unknown>;
      if (typeof id !== "string" || !id) return null;
      return {
        id,
        name: typeof name === "string" ? name : "",
        expiresAt: typeof expiresAt === "number" ? expiresAt : 0,
      };
    } catch {
      return null;
    }
  },

  async setClientCertificate(
    certificate: ClientCertificate | null,
    account = activeAccountId(),
  ): Promise<void> {
    try {
      const key = accountKey(KEYS.CLIENT_CERTIFICATE, account);
      if (certificate) {
        await AsyncStorage.setItem(key, JSON.stringify(certificate));
      } else {
        await AsyncStorage.removeItem(key);
      }
    } catch {}
  },

  /** The theme the phone last showed, for the first frame of a launch. */
  async getThemePreference(): Promise<ThemePreference | null> {
    return readTheme(KEYS.THEME_PREFERENCE);
  },

  async getAccountTheme(
    account = activeAccountId(),
  ): Promise<ThemePreference | null> {
    return readTheme(accountKey(KEYS.ACCOUNT_THEME, account));
  },

  async setAccountTheme(
    preference: ThemePreference,
    account = activeAccountId(),
  ): Promise<void> {
    try {
      await AsyncStorage.setItem(
        accountKey(KEYS.ACCOUNT_THEME, account),
        preference,
      );
    } catch {}
  },

  async setThemePreference(preference: ThemePreference): Promise<void> {
    try {
      await AsyncStorage.setItem(KEYS.THEME_PREFERENCE, preference);
    } catch {}
  },

  async deleteThemePreference(): Promise<void> {
    try {
      await AsyncStorage.removeItem(KEYS.THEME_PREFERENCE);
    } catch {}
  },

  async getDateTimeFormat(): Promise<DateTimeFormat | null> {
    try {
      const value = await AsyncStorage.getItem(
        accountKey(KEYS.DATE_TIME_FORMAT),
      );
      return DATE_TIME_FORMATS.includes(value as DateTimeFormat)
        ? (value as DateTimeFormat)
        : null;
    } catch {
      return null;
    }
  },

  async setDateTimeFormat(format: DateTimeFormat): Promise<void> {
    try {
      await AsyncStorage.setItem(accountKey(KEYS.DATE_TIME_FORMAT), format);
    } catch {}
  },

  async deleteDateTimeFormat(): Promise<void> {
    try {
      await AsyncStorage.removeItem(accountKey(KEYS.DATE_TIME_FORMAT));
    } catch {}
  },

  async getViewModes(): Promise<Record<string, string>> {
    try {
      const raw = await AsyncStorage.getItem(KEYS.VIEW_MODES);
      if (!raw) return {};
      const parsed: unknown = JSON.parse(raw);
      return parsed && typeof parsed === "object"
        ? (parsed as Record<string, string>)
        : {};
    } catch {
      return {};
    }
  },

  async setViewModes(modes: Record<string, string>): Promise<void> {
    try {
      await AsyncStorage.setItem(KEYS.VIEW_MODES, JSON.stringify(modes));
    } catch {}
  },

  /** Album pages' plugin tab or By track, unchecked; see useAlbumGroups. */
  async getAlbumGroupsView(): Promise<string | null> {
    try {
      return await AsyncStorage.getItem(KEYS.ALBUM_GROUPS_VIEW);
    } catch {
      return null;
    }
  },

  async setAlbumGroupsView(view: string): Promise<void> {
    try {
      await AsyncStorage.setItem(KEYS.ALBUM_GROUPS_VIEW, view);
    } catch {}
  },

  /** Each Library list's sort and filters, unchecked; see useLibraryView. */
  async getLibraryViews(): Promise<Record<string, unknown>> {
    try {
      const raw = await AsyncStorage.getItem(KEYS.LIBRARY_VIEWS);
      if (!raw) return {};
      const parsed: unknown = JSON.parse(raw);
      return parsed && typeof parsed === "object"
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  },

  async setLibraryViews(views: Record<string, unknown>): Promise<void> {
    try {
      await AsyncStorage.setItem(KEYS.LIBRARY_VIEWS, JSON.stringify(views));
    } catch {}
  },

  /** The saved playback queue. Its shape lives in lib/player/saved-queue.ts. */
  async getPlaybackQueue(): Promise<string | null> {
    try {
      return await AsyncStorage.getItem(accountKey(KEYS.PLAYBACK_QUEUE));
    } catch {
      return null;
    }
  },

  async setPlaybackQueue(json: string): Promise<void> {
    try {
      await AsyncStorage.setItem(accountKey(KEYS.PLAYBACK_QUEUE), json);
    } catch {}
  },

  async deletePlaybackQueue(): Promise<void> {
    try {
      await AsyncStorage.removeItem(accountKey(KEYS.PLAYBACK_QUEUE));
    } catch {}
  },

  /**
   * How the queue stands against the server's copy. Its shape lives in
   * lib/player/queue-sync.ts.
   */
  async getQueueSync(): Promise<string | null> {
    try {
      return await AsyncStorage.getItem(accountKey(KEYS.QUEUE_SYNC));
    } catch {
      return null;
    }
  },

  async setQueueSync(json: string): Promise<void> {
    try {
      await AsyncStorage.setItem(accountKey(KEYS.QUEUE_SYNC), json);
    } catch {}
  },

  async deleteQueueSync(): Promise<void> {
    try {
      await AsyncStorage.removeItem(accountKey(KEYS.QUEUE_SYNC));
    } catch {}
  },

  /** Plays not yet reported. Their shape lives in lib/player/play-history.ts. */
  async getPlayEventOutbox(server = activeServerId()): Promise<string | null> {
    try {
      return await AsyncStorage.getItem(
        scopedName(KEYS.PLAY_EVENT_OUTBOX, server),
      );
    } catch {
      return null;
    }
  },

  async setPlayEventOutbox(
    json: string,
    server = activeServerId(),
  ): Promise<void> {
    try {
      await AsyncStorage.setItem(
        scopedName(KEYS.PLAY_EVENT_OUTBOX, server),
        json,
      );
    } catch {}
  },

  async deletePlayEventOutbox(server = activeServerId()): Promise<void> {
    try {
      await AsyncStorage.removeItem(scopedName(KEYS.PLAY_EVENT_OUTBOX, server));
    } catch {}
  },

  /**
   * What's saved for offline play. Its shape lives in
   * lib/offline/saved-library.ts; the audio files sit beside it on disk.
   */
  async getSavedOffline(server = activeServerId()): Promise<string | null> {
    try {
      return await AsyncStorage.getItem(scopedName(KEYS.SAVED_OFFLINE, server));
    } catch {
      return null;
    }
  },

  /** Whether a server has a saves record. Null when it can't be read. */
  async hasSavedOffline(server: string): Promise<boolean | null> {
    try {
      const raw = await AsyncStorage.getItem(
        scopedName(KEYS.SAVED_OFFLINE, server),
      );
      return raw !== null;
    } catch {
      return null;
    }
  },

  async setSavedOffline(
    json: string,
    server = activeServerId(),
  ): Promise<void> {
    try {
      await AsyncStorage.setItem(scopedName(KEYS.SAVED_OFFLINE, server), json);
    } catch {}
  },

  async deleteSavedOffline(server = activeServerId()): Promise<void> {
    try {
      await AsyncStorage.removeItem(scopedName(KEYS.SAVED_OFFLINE, server));
    } catch {}
  },

  /** Tracks fetched ahead of the queue. Its shape lives in lib/offline/audio-cache.ts. */
  async getAudioCache(): Promise<string | null> {
    try {
      return await AsyncStorage.getItem(KEYS.AUDIO_CACHE);
    } catch {
      return null;
    }
  },

  async setAudioCache(json: string): Promise<void> {
    try {
      await AsyncStorage.setItem(KEYS.AUDIO_CACHE, json);
    } catch {}
  },

  async deleteAudioCache(): Promise<void> {
    try {
      await AsyncStorage.removeItem(KEYS.AUDIO_CACHE);
    } catch {}
  },

  /** Its shape lives in lib/player/playback-settings.ts. */
  async getPlaybackSettings(): Promise<string | null> {
    try {
      return await AsyncStorage.getItem(KEYS.PLAYBACK_SETTINGS);
    } catch {
      return null;
    }
  },

  async setPlaybackSettings(json: string): Promise<void> {
    try {
      await AsyncStorage.setItem(KEYS.PLAYBACK_SETTINGS, json);
    } catch {}
  },

  /** The account's own choices. Their shape lives in lib/player/playback-settings.ts. */
  async getAccountPlayback(
    account = activeAccountId(),
  ): Promise<string | null> {
    try {
      return await AsyncStorage.getItem(
        accountKey(KEYS.ACCOUNT_PLAYBACK, account),
      );
    } catch {
      return null;
    }
  },

  async setAccountPlayback(
    json: string,
    account = activeAccountId(),
  ): Promise<void> {
    try {
      await AsyncStorage.setItem(
        accountKey(KEYS.ACCOUNT_PLAYBACK, account),
        json,
      );
    } catch {}
  },

  async getOidcSession(): Promise<boolean> {
    try {
      return (
        (await AsyncStorage.getItem(accountKey(KEYS.OIDC_SESSION))) === "true"
      );
    } catch {
      return false;
    }
  },

  // Stored rather than read from health at sign-out, because health needs a
  // reachable server and sign-out has to work without one.
  async setOidcSession(
    logoutUrl: string | null,
    account = activeAccountId(),
  ): Promise<void> {
    const logoutUrlKey = accountKey(KEYS.OIDC_LOGOUT_URL, account);
    try {
      await AsyncStorage.setItem(
        accountKey(KEYS.OIDC_SESSION, account),
        "true",
      );
      if (logoutUrl) {
        await AsyncStorage.setItem(logoutUrlKey, logoutUrl);
      } else {
        await AsyncStorage.removeItem(logoutUrlKey);
      }
    } catch {}
  },

  async getOidcLogoutUrl(account = activeAccountId()): Promise<string | null> {
    try {
      return await AsyncStorage.getItem(
        accountKey(KEYS.OIDC_LOGOUT_URL, account),
      );
    } catch {
      return null;
    }
  },

  async deleteOidcSession(account = activeAccountId()): Promise<void> {
    try {
      await AsyncStorage.multiRemove([
        accountKey(KEYS.OIDC_SESSION, account),
        accountKey(KEYS.OIDC_LOGOUT_URL, account),
      ]);
    } catch {}
  },
};

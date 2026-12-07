import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ThemePreference } from "@/lib/types/theme";
import { DATE_TIME_FORMATS } from "@/lib/types/date-time";
import type { DateTimeFormat } from "@/lib/types/date-time";
import type { TailscaleSettings } from "@/lib/types/tailscale";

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

/** After this long unopened, the app forgets the server and the account. */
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
  DATE_TIME_FORMAT: "date_time_format",
  CUSTOM_HEADERS: "custom_headers",
  TAILSCALE: "tailscale",
  CAST_DISCOVERY: "cast_discovery",
} as const;

export const SecureStorage = {
  async getToken(): Promise<string | null> {
    try {
      return await SecureStore.getItemAsync(KEYS.AUTH_TOKEN);
    } catch {
      return null;
    }
  },

  async setToken(token: string): Promise<void> {
    try {
      await SecureStore.setItemAsync(KEYS.AUTH_TOKEN, token, WHILE_LOCKED);
    } catch {}
  },

  async deleteToken(): Promise<void> {
    try {
      await SecureStore.deleteItemAsync(KEYS.AUTH_TOKEN);
    } catch {}
  },

  async getUser(): Promise<string | null> {
    try {
      return await SecureStore.getItemAsync(KEYS.USER);
    } catch {
      return null;
    }
  },

  async setUser(userJson: string): Promise<void> {
    try {
      await SecureStore.setItemAsync(KEYS.USER, userJson, WHILE_LOCKED);
    } catch {}
  },

  async deleteUser(): Promise<void> {
    try {
      await SecureStore.deleteItemAsync(KEYS.USER);
    } catch {}
  },

  async getExpiresAt(): Promise<number | null> {
    try {
      const val = await SecureStore.getItemAsync(KEYS.EXPIRES_AT);
      return val ? Number(val) : null;
    } catch {
      return null;
    }
  },

  async setExpiresAt(ms: number): Promise<void> {
    try {
      await SecureStore.setItemAsync(KEYS.EXPIRES_AT, String(ms), WHILE_LOCKED);
    } catch {}
  },

  async deleteExpiresAt(): Promise<void> {
    try {
      await SecureStore.deleteItemAsync(KEYS.EXPIRES_AT);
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
        SecureStore.getItemAsync(KEYS.SAVED_USERNAME),
        SecureStore.getItemAsync(KEYS.SAVED_PASSWORD),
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
        SecureStore.setItemAsync(KEYS.SAVED_USERNAME, username, options),
        SecureStore.setItemAsync(KEYS.SAVED_PASSWORD, password, options),
      ]);
    } catch {}
  },

  async deleteCredentials(): Promise<void> {
    try {
      await Promise.all([
        SecureStore.deleteItemAsync(KEYS.SAVED_USERNAME),
        SecureStore.deleteItemAsync(KEYS.SAVED_PASSWORD),
      ]);
    } catch {}
  },

  async getRememberCredentials(): Promise<boolean> {
    try {
      return (
        (await SecureStore.getItemAsync(KEYS.REMEMBER_CREDENTIALS)) === "true"
      );
    } catch {
      return false;
    }
  },

  async setRememberCredentials(value: boolean): Promise<void> {
    try {
      await SecureStore.setItemAsync(
        KEYS.REMEMBER_CREDENTIALS,
        String(value),
        WHILE_LOCKED,
      );
    } catch {}
  },

  async deleteRememberCredentials(): Promise<void> {
    try {
      await SecureStore.deleteItemAsync(KEYS.REMEMBER_CREDENTIALS);
    } catch {}
  },

  async getUseBiometrics(): Promise<boolean> {
    try {
      return (await SecureStore.getItemAsync(KEYS.USE_BIOMETRICS)) === "true";
    } catch {
      return false;
    }
  },

  async setUseBiometrics(value: boolean): Promise<void> {
    try {
      await SecureStore.setItemAsync(
        KEYS.USE_BIOMETRICS,
        String(value),
        WHILE_LOCKED,
      );
    } catch {}
  },

  async deleteUseBiometrics(): Promise<void> {
    try {
      await SecureStore.deleteItemAsync(KEYS.USE_BIOMETRICS);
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

  async getCustomHeaders(): Promise<Record<string, string>> {
    try {
      const raw = await SecureStore.getItemAsync(KEYS.CUSTOM_HEADERS);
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

  async setCustomHeaders(headers: Record<string, string>): Promise<void> {
    try {
      if (Object.keys(headers).length === 0) {
        await SecureStore.deleteItemAsync(KEYS.CUSTOM_HEADERS);
        return;
      }
      await SecureStore.setItemAsync(
        KEYS.CUSTOM_HEADERS,
        JSON.stringify(headers),
        WHILE_LOCKED,
      );
    } catch {}
  },

  async deleteCustomHeaders(): Promise<void> {
    try {
      await SecureStore.deleteItemAsync(KEYS.CUSTOM_HEADERS);
    } catch {}
  },
};

export const AppStorage = {
  /** Whether iOS has been asked for the local network to find Cast devices. */
  async getCastDiscovery(): Promise<boolean> {
    try {
      return (await AsyncStorage.getItem(KEYS.CAST_DISCOVERY)) === "1";
    } catch {
      return false;
    }
  },

  async setCastDiscovery(): Promise<void> {
    try {
      await AsyncStorage.setItem(KEYS.CAST_DISCOVERY, "1");
    } catch {}
  },

  async getServerUrl(): Promise<string | null> {
    try {
      return await AsyncStorage.getItem(KEYS.SERVER_URL);
    } catch {
      return null;
    }
  },

  async setServerUrl(url: string): Promise<void> {
    try {
      await AsyncStorage.setItem(KEYS.SERVER_URL, url);
    } catch {}
  },

  async deleteServerUrl(): Promise<void> {
    try {
      await AsyncStorage.removeItem(KEYS.SERVER_URL);
    } catch {}
  },

  /** Null when the server is reached directly. */
  async getTailscale(): Promise<TailscaleSettings | null> {
    try {
      const raw = await AsyncStorage.getItem(KEYS.TAILSCALE);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== "object" || parsed === null) return null;
      const { controlURL } = parsed as { controlURL?: unknown };
      return typeof controlURL === "string" && controlURL ? { controlURL } : {};
    } catch {
      return null;
    }
  },

  async setTailscale(settings: TailscaleSettings): Promise<void> {
    try {
      await AsyncStorage.setItem(KEYS.TAILSCALE, JSON.stringify(settings));
    } catch {}
  },

  async deleteTailscale(): Promise<void> {
    try {
      await AsyncStorage.removeItem(KEYS.TAILSCALE);
    } catch {}
  },

  async getThemePreference(): Promise<ThemePreference | null> {
    try {
      const value = await AsyncStorage.getItem(KEYS.THEME_PREFERENCE);
      return THEME_PREFERENCES.includes(value as ThemePreference)
        ? (value as ThemePreference)
        : null;
    } catch {
      return null;
    }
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
      const value = await AsyncStorage.getItem(KEYS.DATE_TIME_FORMAT);
      return DATE_TIME_FORMATS.includes(value as DateTimeFormat)
        ? (value as DateTimeFormat)
        : null;
    } catch {
      return null;
    }
  },

  async setDateTimeFormat(format: DateTimeFormat): Promise<void> {
    try {
      await AsyncStorage.setItem(KEYS.DATE_TIME_FORMAT, format);
    } catch {}
  },

  async deleteDateTimeFormat(): Promise<void> {
    try {
      await AsyncStorage.removeItem(KEYS.DATE_TIME_FORMAT);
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
      return await AsyncStorage.getItem(KEYS.PLAYBACK_QUEUE);
    } catch {
      return null;
    }
  },

  async setPlaybackQueue(json: string): Promise<void> {
    try {
      await AsyncStorage.setItem(KEYS.PLAYBACK_QUEUE, json);
    } catch {}
  },

  async deletePlaybackQueue(): Promise<void> {
    try {
      await AsyncStorage.removeItem(KEYS.PLAYBACK_QUEUE);
    } catch {}
  },

  /**
   * How the queue stands against the server's copy. Its shape lives in
   * lib/player/queue-sync.ts.
   */
  async getQueueSync(): Promise<string | null> {
    try {
      return await AsyncStorage.getItem(KEYS.QUEUE_SYNC);
    } catch {
      return null;
    }
  },

  async setQueueSync(json: string): Promise<void> {
    try {
      await AsyncStorage.setItem(KEYS.QUEUE_SYNC, json);
    } catch {}
  },

  async deleteQueueSync(): Promise<void> {
    try {
      await AsyncStorage.removeItem(KEYS.QUEUE_SYNC);
    } catch {}
  },

  /** Plays not yet reported. Their shape lives in lib/player/play-history.ts. */
  async getPlayEventOutbox(): Promise<string | null> {
    try {
      return await AsyncStorage.getItem(KEYS.PLAY_EVENT_OUTBOX);
    } catch {
      return null;
    }
  },

  async setPlayEventOutbox(json: string): Promise<void> {
    try {
      await AsyncStorage.setItem(KEYS.PLAY_EVENT_OUTBOX, json);
    } catch {}
  },

  async deletePlayEventOutbox(): Promise<void> {
    try {
      await AsyncStorage.removeItem(KEYS.PLAY_EVENT_OUTBOX);
    } catch {}
  },

  /**
   * What's saved for offline play. Its shape lives in
   * lib/offline/saved-library.ts; the audio files sit beside it on disk.
   */
  async getSavedOffline(): Promise<string | null> {
    try {
      return await AsyncStorage.getItem(KEYS.SAVED_OFFLINE);
    } catch {
      return null;
    }
  },

  async setSavedOffline(json: string): Promise<void> {
    try {
      await AsyncStorage.setItem(KEYS.SAVED_OFFLINE, json);
    } catch {}
  },

  async deleteSavedOffline(): Promise<void> {
    try {
      await AsyncStorage.removeItem(KEYS.SAVED_OFFLINE);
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

  async getOidcSession(): Promise<boolean> {
    try {
      return (await AsyncStorage.getItem(KEYS.OIDC_SESSION)) === "true";
    } catch {
      return false;
    }
  },

  // Stored rather than read from health at sign-out, because health needs a
  // reachable server and sign-out has to work without one.
  async setOidcSession(logoutUrl: string | null): Promise<void> {
    try {
      await AsyncStorage.setItem(KEYS.OIDC_SESSION, "true");
      if (logoutUrl) {
        await AsyncStorage.setItem(KEYS.OIDC_LOGOUT_URL, logoutUrl);
      } else {
        await AsyncStorage.removeItem(KEYS.OIDC_LOGOUT_URL);
      }
    } catch {}
  },

  async getOidcLogoutUrl(): Promise<string | null> {
    try {
      return await AsyncStorage.getItem(KEYS.OIDC_LOGOUT_URL);
    } catch {
      return null;
    }
  },

  async deleteOidcSession(): Promise<void> {
    try {
      await AsyncStorage.multiRemove([KEYS.OIDC_SESSION, KEYS.OIDC_LOGOUT_URL]);
    } catch {}
  },
};

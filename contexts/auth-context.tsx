import { getMe } from "@/lib/api/auth";
import {
  getAuthToken,
  notifyReAuthResult,
  setAuthToken,
  setBaseUrl,
  setCustomHeaders,
  setOnAccountSuspended,
  setOnAuthRefreshed,
  setOnSessionExpired,
} from "@/lib/api/client";
import { getServerHealth } from "@/lib/api/health";
import { forgetDateTimeFormat, restoreDateTimeFormat } from "@/lib/date-time";
import { onForeground } from "@/lib/foreground";
import { sessionChanged } from "@/lib/headless-session";
import { forgetPlayHistory } from "@/lib/player/play-history";
import { forgetQueue } from "@/lib/player/player";
import { forgetQueueSync } from "@/lib/player/queue-sync";
import { forgetAccount as forgetSiriAccount } from "@/modules/siri";
import { forgetAudioCache } from "@/lib/offline/audio-cache";
import { forgetSavedLibrary } from "@/lib/offline/saved-library";
import { AppStorage, INACTIVITY_RESET_MS, SecureStorage } from "@/lib/storage";
import {
  forgetGateway,
  gatewayUrlFor,
  isTailscaleAvailable,
  signInWhenAsked,
  startGateway,
} from "@/lib/tailscale";
import type { HealthResponse, User } from "@/lib/types/auth";
import type { TailscaleSettings } from "@/lib/types/tailscale";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

type ServerHealth = Pick<
  HealthResponse,
  "authRequired" | "onboardingRequired" | "oidcEnabled" | "oidcLogoutUrl"
>;

type AuthContextValue = {
  serverUrl: string | null;
  /** Set when the app reaches the server through its own Tailscale node. */
  tailscale: TailscaleSettings | null;
  customHeaders: Record<string, string>;
  token: string | null;
  user: User | null;
  isRestoring: boolean;
  /**
   * True once the user object is as settled as startup can make it: restore
   * finished, and any server-side user recovery has completed or failed.
   * Screens whose structure depends on permissions (the tab bar) must wait
   * for this instead of `isRestoring`, or they render once with provisional
   * permissions and rebuild when the user arrives.
   */
  isUserResolved: boolean;
  serverHealth: ServerHealth | null;
  isOidcSession: boolean;
  /**
   * Provider logout URL waiting to be opened. Sign-out sets it;
   * `OidcLogoutWebView` clears it once the provider has been visited.
   */
  pendingOidcLogoutUrl: string | null;
  rememberCredentials: boolean;
  useBiometrics: boolean;
  sessionExpired: boolean;
  /**
   * The server refused a sign-in because the account is suspended or disabled.
   * Stays set after sign-out, until the user has read the message.
   */
  accountSuspended: boolean;
  setServer: (
    url: string,
    health: HealthResponse,
    customHeaders: Record<string, string>,
    tailscale: TailscaleSettings | null,
  ) => Promise<void>;
  saveCustomHeaders: (headers: Record<string, string>) => Promise<void>;
  setAuth: (token: string, user: User, expiresAt?: number) => Promise<void>;
  markOidcSession: (logoutUrl: string | null) => Promise<void>;
  requestOidcLogout: (logoutUrl: string) => void;
  finishOidcLogout: () => void;
  clearAuth: () => Promise<void>;
  clearAll: () => Promise<void>;
  setRememberCredentials: (value: boolean) => Promise<void>;
  setUseBiometrics: (value: boolean) => Promise<void>;
  saveCredentials: (username: string, password: string) => Promise<void>;
  updateExpiresAt: (expiresAt: number) => Promise<void>;
  dismissSessionExpired: () => void;
  setSessionExpired: (value: boolean) => void;
  markAccountSuspended: () => void;
  dismissAccountSuspended: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Stop the player and forget the queue, then the tracks fetched ahead of it.
 * In that order, so the engine isn't left playing a file that's just gone.
 * The server's copy of the queue stays for the account's other devices; the
 * sync stops first, so the emptied queue isn't sent there.
 */
function forgetPlayback(): Promise<void> {
  // Siri mustn't offer the next account this one's playlists and plays.
  forgetSiriAccount();
  return forgetQueueSync()
    .then(() => forgetQueue())
    .catch(() => {})
    .then(() => forgetAudioCache());
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [serverUrl, setServerUrl] = useState<string | null>(null);
  const [tailscale, setTailscaleState] = useState<TailscaleSettings | null>(
    null,
  );
  const [customHeaders, setCustomHeadersState] = useState<
    Record<string, string>
  >({});
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [serverHealth, setServerHealth] = useState<ServerHealth | null>(null);
  const [isOidcSession, setIsOidcSession] = useState(false);
  const [pendingOidcLogoutUrl, setPendingOidcLogoutUrl] = useState<
    string | null
  >(null);
  const [isRestoring, setIsRestoring] = useState(true);
  const [rememberCreds, setRememberCreds] = useState(false);
  const [biometrics, setBiometrics] = useState(false);
  const [sessionExpired, setSessionExpiredState] = useState(false);
  const [accountSuspended, setAccountSuspended] = useState(false);
  const [userRecoveryAttempted, setUserRecoveryAttempted] = useState(false);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);

  // Restore persisted state on mount
  useEffect(() => {
    (async () => {
      try {
        const [
          storedUrl,
          storedToken,
          storedUserJson,
          remember,
          bio,
          creds,
          storedExpiry,
          lastActive,
          oidcSession,
          storedHeaders,
          storedTailscale,
        ] = await Promise.all([
          AppStorage.getServerUrl(),
          SecureStorage.getToken(),
          SecureStorage.getUser(),
          SecureStorage.getRememberCredentials(),
          SecureStorage.getUseBiometrics(),
          SecureStorage.getCredentials(),
          SecureStorage.getExpiresAt(),
          SecureStorage.getLastActiveAt(),
          AppStorage.getOidcSession(),
          SecureStorage.getCustomHeaders(),
          AppStorage.getTailscale(),
        ]);

        // Render the first frame with the server's format instead of the
        // device default, which bootstrap would otherwise correct a beat later.
        await restoreDateTimeFormat();

        // Hard expire after 30 days of inactivity with full reset to login screen
        if (lastActive && Date.now() - lastActive > INACTIVITY_RESET_MS) {
          forgetSiriAccount();
          // Not awaited: it can take a while offline, and a later connect
          // waits for it anyway.
          if (storedTailscale) void forgetGateway(storedTailscale);
          await Promise.all([
            AppStorage.deleteServerUrl(),
            AppStorage.deleteTailscale(),
            SecureStorage.deleteToken(),
            SecureStorage.deleteUser(),
            SecureStorage.deleteCredentials(),
            SecureStorage.deleteRememberCredentials(),
            SecureStorage.deleteUseBiometrics(),
            SecureStorage.deleteExpiresAt(),
            SecureStorage.deleteLastActiveAt(),
            SecureStorage.deleteCustomHeaders(),
            AppStorage.deleteOidcSession(),
            AppStorage.deletePlaybackQueue(),
            AppStorage.deleteQueueSync(),
            AppStorage.deletePlayEventOutbox(),
            forgetAudioCache(),
            forgetSavedLibrary(),
            forgetDateTimeFormat(),
          ]);
          return;
        }

        if (storedUrl) {
          let baseUrl = storedUrl;
          if (storedTailscale && isTailscaleAvailable) {
            try {
              baseUrl = await startGateway(storedUrl, storedTailscale);
              // A node removed from the tailnet has to sign in again.
              signInWhenAsked();
            } catch {
              // Straight to the server, which works only on the tailnet.
            }
          }
          setServerUrl(storedUrl);
          setTailscaleState(storedTailscale);
          setBaseUrl(baseUrl);
          setCustomHeaders(storedHeaders);
          setCustomHeadersState(storedHeaders);
        }

        // An SSO session keeps no saved password. One beside it was left by an
        // older Sign Out on Session Expired, and a lost session would sign in
        // with it, as the account that saved it.
        const strayCreds = oidcSession && !!creds;
        if (strayCreds) {
          await Promise.all([
            SecureStorage.deleteCredentials(),
            SecureStorage.setRememberCredentials(false),
          ]);
        }
        const keptRemember = remember && !strayCreds;
        const keptCreds = strayCreds ? null : creds;

        if (storedToken) {
          setToken(storedToken);
          setAuthToken(storedToken);
          // Opening the app is activity. Otherwise a session that renews itself
          // is reset a month after its sign-in.
          void SecureStorage.setLastActiveAt(Date.now());
          // Saved before Siri, these kept the keychain's default, which a
          // locked phone can't read. Saving them again lets Siri use them.
          void SecureStorage.setToken(storedToken);
          if (storedUserJson) void SecureStorage.setUser(storedUserJson);
          if (Object.keys(storedHeaders).length > 0) {
            void SecureStorage.setCustomHeaders(storedHeaders);
          }
          // The same for what a 401 reads to sign in again silently, which a
          // locked phone playing music must read too.
          if (keptRemember) void SecureStorage.setRememberCredentials(true);
          if (bio) void SecureStorage.setUseBiometrics(true);
          if (keptRemember && keptCreds) {
            void SecureStorage.setCredentials(
              keptCreds.username,
              keptCreds.password,
              { whileLocked: true },
            );
          }
          if (storedExpiry) void SecureStorage.setExpiresAt(storedExpiry);
        }

        if (storedUserJson) {
          try {
            setUser(JSON.parse(storedUserJson));
          } catch {}
        }

        setRememberCreds(keptRemember);
        setBiometrics(bio);
        setIsOidcSession(oidcSession);
        if (storedExpiry) setExpiresAt(storedExpiry);
      } finally {
        setIsRestoring(false);
      }
    })();
  }, []);

  // The user saved at sign-in keeps the permissions it had then, and an admin
  // can change them at any time. So the server's copy replaces it at launch
  // and on each return from the background, from bootstrap as the web reads
  // it: /auth/me leaves out the permissions the server grants by default.
  // This also recovers a saved user that's missing or unreadable, which would
  // fail every permission check closed. Outside the restore block, so the
  // splash screen doesn't wait for it.
  const savedUser = useRef(user);
  useEffect(() => {
    savedUser.current = user;
  }, [user]);
  const latestRefresh = useRef(0);

  const refreshUser = useCallback(async () => {
    const asked = getAuthToken();
    if (!asked) return;
    const refresh = ++latestRefresh.current;
    try {
      const { user: fresh } = await getServerHealth();
      // A newer refresh, a sign-out or another sign-in came after this one.
      if (refresh !== latestRefresh.current || getAuthToken() !== asked) return;
      // No user means the session has gone, which the next request handles.
      if (!fresh?.permissions) return;
      const json = JSON.stringify(fresh);
      if (json === JSON.stringify(savedUser.current)) return;
      setUser(fresh);
      await SecureStorage.setUser(json);
    } catch {
      // Not fatal: the saved user stays.
    }
  }, []);

  const refreshedAtLaunch = useRef(false);
  useEffect(() => {
    if (isRestoring || refreshedAtLaunch.current) return;
    refreshedAtLaunch.current = true;
    if (!token) return;
    void (async () => {
      await refreshUser();
      setUserRecoveryAttempted(true);
    })();
  }, [isRestoring, token, refreshUser]);

  useEffect(() => {
    if (!token) return;
    return onForeground(() => void refreshUser());
  }, [token, refreshUser]);

  // Wire up interceptor callbacks
  useEffect(() => {
    setOnSessionExpired(() => setSessionExpiredState(true));
    setOnAccountSuspended(() => setAccountSuspended(true));
    // The client has stored the new session by the time it calls this.
    setOnAuthRefreshed((newToken, userJson, newExpiresAt) => {
      setToken(newToken);
      setAuthToken(newToken);
      setExpiresAt(newExpiresAt);
      try {
        setUser(JSON.parse(userJson));
      } catch {}
      sessionChanged("renewed");
    });
    return () => {
      setOnSessionExpired(null);
      setOnAccountSuspended(null);
      setOnAuthRefreshed(null);
    };
  }, []);

  // Aurral moves a session's expiry forward as it's used, so the expiry saved
  // at sign-in falls behind. A minute before it, or at once on a launch
  // after it, the server says whether the session still stands. An answer
  // brings the new expiry. A refused session reaches the client's 401
  // handling, which signs in again silently or opens Session Expired.
  useEffect(() => {
    if (!expiresAt || !token) return;
    let cancelled = false;
    const delay = Math.max(0, expiresAt - Date.now() - 60_000);
    const timer = setTimeout(async () => {
      try {
        const me = await getMe();
        if (cancelled || !me.expiresAt) return;
        setExpiresAt(me.expiresAt);
        await SecureStorage.setExpiresAt(me.expiresAt);
      } catch {
        // Anything else, such as no connection, says nothing about the
        // session, so the next request finds out.
      }
    }, delay);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [expiresAt, token]);

  const setServer = useCallback(
    async (
      url: string,
      health: HealthResponse,
      headers: Record<string, string>,
      tailscaleSettings: TailscaleSettings | null,
    ) => {
      setServerUrl(url);
      setTailscaleState(tailscaleSettings);
      // Connecting opened the gateway already.
      setBaseUrl(tailscaleSettings ? (gatewayUrlFor(url) ?? url) : url);
      setCustomHeaders(headers);
      setCustomHeadersState(headers);
      setServerHealth({
        authRequired: health.authRequired,
        onboardingRequired: health.onboardingRequired,
        oidcEnabled: health.oidcEnabled,
        oidcLogoutUrl: health.oidcLogoutUrl,
      });
      await Promise.all([
        AppStorage.setServerUrl(url),
        SecureStorage.setCustomHeaders(headers),
        tailscaleSettings
          ? AppStorage.setTailscale(tailscaleSettings)
          : AppStorage.deleteTailscale(),
      ]);
      // A node an earlier, unfinished Tailscale connect left on the phone.
      if (!tailscaleSettings) void forgetGateway(null);
    },
    [],
  );

  const saveCustomHeaders = useCallback(
    async (headers: Record<string, string>) => {
      setCustomHeaders(headers);
      setCustomHeadersState(headers);
      await SecureStorage.setCustomHeaders(headers);
    },
    [],
  );

  const setAuth = useCallback(
    async (newToken: string, newUser: User, newExpiresAt?: number) => {
      setToken(newToken);
      setUser(newUser);
      setAuthToken(newToken);
      if (newExpiresAt) setExpiresAt(newExpiresAt);
      const saves: Promise<void>[] = [
        SecureStorage.setToken(newToken),
        SecureStorage.setUser(JSON.stringify(newUser)),
        SecureStorage.setLastActiveAt(Date.now()),
      ];
      if (newExpiresAt) saves.push(SecureStorage.setExpiresAt(newExpiresAt));
      try {
        await Promise.all(saves);
      } finally {
        sessionChanged("signedIn");
      }
    },
    [],
  );

  // An SSO session keeps no saved password. One from an earlier account
  // would sign this session's lost session back in as that account.
  const markOidcSession = useCallback(async (logoutUrl: string | null) => {
    setIsOidcSession(true);
    setRememberCreds(false);
    await Promise.all([
      AppStorage.setOidcSession(logoutUrl),
      SecureStorage.setRememberCredentials(false),
      SecureStorage.deleteCredentials(),
    ]);
  }, []);

  const requestOidcLogout = useCallback((logoutUrl: string) => {
    setPendingOidcLogoutUrl(logoutUrl);
  }, []);

  const finishOidcLogout = useCallback(() => {
    setPendingOidcLogoutUrl(null);
  }, []);

  const clearAuth = useCallback(async () => {
    setToken(null);
    setUser(null);
    setExpiresAt(null);
    setAuthToken(null);
    setIsOidcSession(false);
    // Signing out ends any re-auth in progress. A prompt left open would sit
    // over the login screen, and the requests waiting on it would never settle.
    setSessionExpiredState(false);
    notifyReAuthResult(false);
    try {
      await Promise.all([
        forgetPlayback(),
        SecureStorage.deleteToken(),
        SecureStorage.deleteUser(),
        SecureStorage.deleteExpiresAt(),
        AppStorage.deleteOidcSession(),
      ]);
    } finally {
      sessionChanged("signedOut");
    }
  }, []);

  const clearAll = useCallback(async () => {
    setServerUrl(null);
    setTailscaleState(null);
    setToken(null);
    setUser(null);
    setServerHealth(null);
    setBaseUrl("");
    setCustomHeaders({});
    setCustomHeadersState({});
    setAuthToken(null);
    setRememberCreds(false);
    setBiometrics(false);
    setIsOidcSession(false);
    try {
      const storedTailscale = await AppStorage.getTailscale();
      // Not awaited: it can take a while offline, and a later connect waits
      // for it anyway.
      void forgetGateway(storedTailscale);
      await Promise.all([
        AppStorage.deleteServerUrl(),
        AppStorage.deleteTailscale(),
        AppStorage.deleteOidcSession(),
        forgetPlayback(),
        forgetPlayHistory(),
        forgetSavedLibrary(),
        forgetDateTimeFormat(),
        SecureStorage.deleteToken(),
        SecureStorage.deleteUser(),
        SecureStorage.deleteCredentials(),
        SecureStorage.deleteRememberCredentials(),
        SecureStorage.deleteUseBiometrics(),
        SecureStorage.deleteExpiresAt(),
        SecureStorage.deleteLastActiveAt(),
        SecureStorage.deleteCustomHeaders(),
      ]);
    } finally {
      sessionChanged("signedOut");
    }
  }, []);

  const setRememberCredentials = useCallback(
    async (value: boolean) => {
      setRememberCreds(value);
      const writes: Promise<void>[] = [
        SecureStorage.setRememberCredentials(value),
      ];
      // Remember-me supersedes biometrics: when the user opts into silent
      // re-auth, turn off the Face ID gate so stored state stays consistent.
      if (value && biometrics) {
        setBiometrics(false);
        writes.push(SecureStorage.setUseBiometrics(false));
      }
      // If both remember and biometrics are off, clear stored credentials
      if (!value && !biometrics) {
        writes.push(SecureStorage.deleteCredentials());
      }
      await Promise.all(writes);
    },
    [biometrics],
  );

  const setUseBiometricsValue = useCallback(
    async (value: boolean) => {
      setBiometrics(value);
      await SecureStorage.setUseBiometrics(value);
      // If both remember and biometrics are off, clear stored credentials
      if (!value && !rememberCreds) {
        await SecureStorage.deleteCredentials();
      }
    },
    [rememberCreds],
  );

  const saveCredentials = useCallback(
    async (username: string, password: string) => {
      // Save if either remember or biometrics is enabled
      if (!rememberCreds && !biometrics) return;
      await SecureStorage.setCredentials(username, password, {
        whileLocked: rememberCreds,
      });
    },
    [rememberCreds, biometrics],
  );

  const updateExpiresAt = useCallback(async (newExpiresAt: number) => {
    setExpiresAt(newExpiresAt);
    await SecureStorage.setExpiresAt(newExpiresAt);
  }, []);

  const dismissSessionExpired = useCallback(() => {
    setSessionExpiredState(false);
  }, []);

  const setSessionExpired = useCallback((value: boolean) => {
    setSessionExpiredState(value);
  }, []);

  const markAccountSuspended = useCallback(() => {
    setAccountSuspended(true);
  }, []);

  const dismissAccountSuspended = useCallback(() => {
    setAccountSuspended(false);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      serverUrl,
      tailscale,
      customHeaders,
      token,
      user,
      isRestoring,
      isUserResolved:
        !isRestoring && (!token || !!user || userRecoveryAttempted),
      serverHealth,
      isOidcSession,
      pendingOidcLogoutUrl,
      rememberCredentials: rememberCreds,
      useBiometrics: biometrics,
      sessionExpired,
      accountSuspended,
      setServer,
      saveCustomHeaders,
      setAuth,
      markOidcSession,
      requestOidcLogout,
      finishOidcLogout,
      clearAuth,
      clearAll,
      setRememberCredentials,
      setUseBiometrics: setUseBiometricsValue,
      saveCredentials,
      updateExpiresAt,
      dismissSessionExpired,
      setSessionExpired,
      markAccountSuspended,
      dismissAccountSuspended,
    }),
    [
      serverUrl,
      tailscale,
      customHeaders,
      token,
      user,
      isRestoring,
      userRecoveryAttempted,
      serverHealth,
      isOidcSession,
      pendingOidcLogoutUrl,
      rememberCreds,
      biometrics,
      sessionExpired,
      accountSuspended,
      setServer,
      saveCustomHeaders,
      setAuth,
      markOidcSession,
      requestOidcLogout,
      finishOidcLogout,
      clearAuth,
      clearAll,
      setRememberCredentials,
      setUseBiometricsValue,
      saveCredentials,
      updateExpiresAt,
      dismissSessionExpired,
      setSessionExpired,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}

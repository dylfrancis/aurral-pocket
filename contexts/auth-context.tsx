import {
  FIRST_ACCOUNT_ID,
  activeAccountId,
  activeServerId,
} from "@/lib/account-scope";
import {
  accountForUser,
  accountToReturnTo,
  activateAccount,
  activateNewAccount,
  activeAccount,
  dropAccount,
  getAccounts,
  loadAccounts,
  markSignedIn,
  markSignedOut,
  nextSignedInAccount,
  otherAccounts,
  saveAccountServer,
  type SavedAccount,
} from "@/lib/accounts";
import { openAccountSettings } from "@/lib/account-settings";
import { endSessionAt, getMe } from "@/lib/api/auth";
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
import { forgetDiscordLink } from "@/lib/discord";
import { forgetQueue, putAwayQueue } from "@/lib/player/player";
import { forgetQueueSync, pauseQueueSync } from "@/lib/player/queue-sync";
import { queryClient } from "@/lib/query-client";
import { forgetAccount as forgetSiriAccount } from "@/modules/siri";
import { forgetAudioCache } from "@/lib/offline/audio-cache";
import {
  followActiveServer,
  forgetSavedLibrary,
  forgetSavesOf,
  forgetSavesOfServer,
} from "@/lib/offline/saved-library";
import { copyLayoutsToNewAccount } from "@/lib/settings-sync";
import {
  forgetUnusedCertificates,
  type ClientCertificate,
} from "@/lib/client-certificates";
import { needsGateway } from "@/lib/gateway-route";
import { AppStorage, INACTIVITY_RESET_MS, SecureStorage } from "@/lib/storage";
import {
  forgetGateway,
  gatewayUrlFor,
  isTailscaleAvailable,
  signInWhenAsked,
  startGateway,
  stopGateway,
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
  /** Set when the server asks for a client certificate (mTLS). */
  clientCertificate: ClientCertificate | null;
  customHeaders: Record<string, string>;
  token: string | null;
  user: User | null;
  isRestoring: boolean;
  /** Between two accounts, with neither signed in yet. */
  isSwitching: boolean;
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
    clientCertificate: ClientCertificate | null,
  ) => Promise<void>;
  saveCustomHeaders: (headers: Record<string, string>) => Promise<void>;
  /** Keeps a certificate the server has just answered with, or none. */
  saveClientCertificate: (
    certificate: ClientCertificate | null,
  ) => Promise<void>;
  setAuth: (token: string, user: User, expiresAt?: number) => Promise<void>;
  markOidcSession: (logoutUrl: string | null) => Promise<void>;
  requestOidcLogout: (logoutUrl: string) => void;
  finishOidcLogout: () => void;
  /** Opens another account, with its music paused where it was left. */
  switchAccount: (id: string) => Promise<void>;
  /** Opens Get Started for another account. Cancelling comes back to this one. */
  addAccount: () => Promise<void>;
  /**
   * Signs this account out and opens the next signed-in one. With `stay`, or
   * with none left, its sign-in screen opens.
   */
  clearAuth: (options?: { stay?: boolean }) => Promise<void>;
  /** Signs every other account out. Their downloads stay. */
  clearOtherAuth: () => Promise<void>;
  /**
   * Forgets this account with its downloads, then opens the one it was added
   * from or the next. With `startOver`, or with none left, Get Started opens.
   */
  removeAccount: (options?: { startOver?: boolean }) => Promise<void>;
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
 * Stop the player for another account to take over. The queue stays saved
 * where it stopped, for the account's return.
 */
function putAwayPlayback(): Promise<void> {
  forgetSiriAccount();
  return pauseQueueSync()
    .then(() => putAwayQueue())
    .catch(() => {})
    .then(() => forgetAudioCache());
}

/** The name a Tailscale node the active account joins goes by. */
function activeNode(): string | undefined {
  const id = activeAccountId();
  return id === FIRST_ACCOUNT_ID ? undefined : id;
}

/**
 * Opens the account of a user who signed in at another one's sign-in screen,
 * with the headers and sign-in options chosen there.
 */
async function moveSignInTo(account: SavedAccount): Promise<void> {
  const from = activeAccount();
  const fromId = activeAccountId();
  const [headers, remember, bio, tailscale, certificate] = await Promise.all([
    SecureStorage.getCustomHeaders(),
    SecureStorage.getRememberCredentials(),
    SecureStorage.getUseBiometrics(),
    AppStorage.getTailscale(),
    AppStorage.getClientCertificate(),
  ]);
  await Promise.all([
    AppStorage.setServerUrl(account.serverUrl, account.id),
    SecureStorage.setCustomHeaders(headers, account.id),
    tailscale
      ? AppStorage.setTailscale(tailscale, account.id)
      : AppStorage.deleteTailscale(account.id),
    AppStorage.setClientCertificate(certificate, account.id),
    AppStorage.deleteOidcSession(account.id),
    SecureStorage.deleteSession(account.id),
    SecureStorage.deleteSession(fromId),
  ]);
  await Promise.all([
    SecureStorage.setRememberCredentials(remember, account.id),
    SecureStorage.setUseBiometrics(bio, account.id),
  ]);
  activateAccount(account.id);
  markSignedOut(fromId);
  if (from?.isNew) {
    dropAccount(fromId);
    await Promise.all([
      AppStorage.deleteAccount(fromId),
      SecureStorage.deleteAccount(fromId),
    ]);
  }
  await followActiveServer();
  // The certificate the account had before, now that it has this one.
  void forgetUnusedCertificates().catch(() => {});
}

/** The 30-day reset: every account, with its downloads and Tailscale node. */
async function forgetEveryAccount(): Promise<void> {
  const accounts = getAccounts();
  const nodes = await Promise.all(
    accounts.map((account) => AppStorage.getTailscale(account.id)),
  );
  // Not awaited: it can take a while offline, and a later connect waits for
  // it anyway.
  for (const tailscale of nodes) {
    if (tailscale) void forgetGateway(tailscale);
  }
  const openServerId = activeServerId();
  const otherServerIds = new Set(
    accounts
      .map((account) => account.serverId)
      .filter((serverId) => serverId !== openServerId),
  );
  await Promise.all([
    ...[activeAccountId(), ...accounts.map((account) => account.id)].flatMap(
      (id) => [
        AppStorage.deleteAccount(id),
        SecureStorage.deleteAccount(id),
        forgetDiscordLink(id, { shared: true }),
      ],
    ),
    SecureStorage.deleteLastActiveAt(),
    AppStorage.deletePlayEventOutbox(openServerId),
    forgetAudioCache(),
    forgetSavedLibrary(),
    forgetDateTimeFormat(),
    ...[...otherServerIds].flatMap((serverId) => [
      AppStorage.deletePlayEventOutbox(serverId),
      forgetSavesOfServer(serverId),
    ]),
  ]);
  accounts.forEach((account) => dropAccount(account.id));
  activateNewAccount();
  await followActiveServer();
  await forgetUnusedCertificates();
}

/**
 * Signs an account that isn't open out, here and on its server. A server
 * reached through the gateway, over Tailscale or with a client certificate,
 * isn't told: only the open account's gateway runs.
 */
async function endOtherSession(account: SavedAccount): Promise<string | null> {
  const [token, headers, tailscale, certificate, oidcLogoutUrl] =
    await Promise.all([
      SecureStorage.getToken(account.id),
      SecureStorage.getCustomHeaders(account.id),
      AppStorage.getTailscale(account.id),
      AppStorage.getClientCertificate(account.id),
      AppStorage.getOidcLogoutUrl(account.id),
    ]);
  if (token && !needsGateway({ tailscale, certificate })) {
    void endSessionAt(account.serverUrl, token, headers).catch(() => {});
  }
  await Promise.all([
    SecureStorage.deleteSession(account.id),
    AppStorage.deleteSession(account.id),
    forgetDiscordLink(account.id),
  ]);
  markSignedOut(account.id);
  return oidcLogoutUrl;
}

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

/** Refresh last-active timestamp at most once every 6 hours (vs 30-day expiry). */
const LAST_ACTIVE_TOUCH_INTERVAL_MS = 6 * 60 * 60 * 1000;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [serverUrl, setServerUrl] = useState<string | null>(null);
  const [tailscale, setTailscaleState] = useState<TailscaleSettings | null>(
    null,
  );
  const [clientCertificate, setClientCertificateState] =
    useState<ClientCertificate | null>(null);
  const [customHeaders, setCustomHeadersState] = useState<
    Record<string, string>
  >({});
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [serverHealth, setServerHealth] = useState<ServerHealth | null>(null);
  const [isOidcSession, setIsOidcSession] = useState(false);
  const [oidcLogoutUrls, setOidcLogoutUrls] = useState<string[]>([]);
  const [isRestoring, setIsRestoring] = useState(true);
  const [isSwitching, setIsSwitching] = useState(false);
  const [rememberCreds, setRememberCreds] = useState(false);
  const [biometrics, setBiometrics] = useState(false);
  const [sessionExpired, setSessionExpiredState] = useState(false);
  const [accountSuspended, setAccountSuspended] = useState(false);
  const [userRecoveryAttempted, setUserRecoveryAttempted] = useState(false);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);

  const restoreAccount = useCallback(async (lastActiveAt?: number | null) => {
    const [
      storedUrl,
      storedToken,
      storedUserJson,
      remember,
      bio,
      creds,
      storedExpiry,
      oidcSession,
      storedHeaders,
      storedTailscale,
      storedCertificate,
      keychainMigrated,
    ] = await Promise.all([
      AppStorage.getServerUrl(),
      SecureStorage.getToken(),
      SecureStorage.getUser(),
      SecureStorage.getRememberCredentials(),
      SecureStorage.getUseBiometrics(),
      SecureStorage.getCredentials(),
      SecureStorage.getExpiresAt(),
      AppStorage.getOidcSession(),
      SecureStorage.getCustomHeaders(),
      AppStorage.getTailscale(),
      AppStorage.getClientCertificate(),
      AppStorage.getKeychainMigrated(),
    ]);

    // Render the first frame with the server's format instead of the
    // device default, which bootstrap would otherwise correct a beat later.
    await restoreDateTimeFormat();

    if (storedUrl) {
      let baseUrl = storedUrl;
      const route = {
        tailscale: storedTailscale,
        certificate: storedCertificate,
      };
      if (needsGateway(route) && isTailscaleAvailable) {
        try {
          baseUrl = await startGateway(storedUrl, route);
          // A node removed from the tailnet has to sign in again.
          if (storedTailscale) signInWhenAsked();
        } catch {
          // Straight to the server, which works only on the tailnet, or
          // without a client certificate.
        }
      }
      setServerUrl(storedUrl);
      setTailscaleState(storedTailscale);
      setClientCertificateState(storedCertificate);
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
      // is reset a month after its sign-in. Throttled to avoid a Keychain
      // write on every launch.
      const now = Date.now();
      if (
        !lastActiveAt ||
        now - lastActiveAt >= LAST_ACTIVE_TOUCH_INTERVAL_MS
      ) {
        void SecureStorage.setLastActiveAt(now);
      }
      // Saved before Siri, these kept the keychain's default, which a
      // locked phone can't read. Re-save once per account so Siri can read them.
      if (!keychainMigrated) {
        const migrations: Promise<void>[] = [
          SecureStorage.setToken(storedToken),
        ];
        if (storedUserJson) {
          migrations.push(SecureStorage.setUser(storedUserJson));
        }
        if (Object.keys(storedHeaders).length > 0) {
          migrations.push(SecureStorage.setCustomHeaders(storedHeaders));
        }
        // The same for what a 401 reads to sign in again silently, which a
        // locked phone playing music must read too.
        if (keptRemember) {
          migrations.push(SecureStorage.setRememberCredentials(true));
        }
        if (bio) migrations.push(SecureStorage.setUseBiometrics(true));
        if (keptRemember && keptCreds) {
          migrations.push(
            SecureStorage.setCredentials(
              keptCreds.username,
              keptCreds.password,
              { whileLocked: true },
            ),
          );
        }
        if (storedExpiry) {
          migrations.push(SecureStorage.setExpiresAt(storedExpiry));
        }
        void Promise.all(migrations).then(() =>
          AppStorage.setKeychainMigrated(),
        );
      }
    }

    if (storedUserJson) {
      try {
        const restored: User = JSON.parse(storedUserJson);
        setUser(restored);
        if (storedToken) markSignedIn(restored);
      } catch {}
    }

    setRememberCreds(keptRemember);
    setBiometrics(bio);
    setIsOidcSession(oidcSession);
    if (storedExpiry) setExpiresAt(storedExpiry);
  }, []);

  // Restore persisted state on mount
  useEffect(() => {
    (async () => {
      try {
        await loadAccounts();
        // Hard expire after 30 days of inactivity with full reset to login screen
        const lastActive = await SecureStorage.getLastActiveAt();
        if (lastActive && Date.now() - lastActive > INACTIVITY_RESET_MS) {
          forgetSiriAccount();
          await forgetEveryAccount();
          await openAccountSettings();
          return;
        }
        await Promise.all([openAccountSettings(), restoreAccount(lastActive)]);
        // Ones imported for a connect the app was closed during.
        void forgetUnusedCertificates().catch(() => {});
      } finally {
        setIsRestoring(false);
      }
    })();
  }, [restoreAccount]);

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
      markSignedIn(fresh);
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
      certificate: ClientCertificate | null,
    ) => {
      setServerUrl(url);
      setTailscaleState(tailscaleSettings);
      setClientCertificateState(certificate);
      // Connecting opened the gateway already.
      setBaseUrl(
        needsGateway({ tailscale: tailscaleSettings, certificate })
          ? (gatewayUrlFor(url) ?? url)
          : url,
      );
      setCustomHeaders(headers);
      setCustomHeadersState(headers);
      setServerHealth({
        authRequired: health.authRequired,
        onboardingRequired: health.onboardingRequired,
        oidcEnabled: health.oidcEnabled,
        oidcLogoutUrl: health.oidcLogoutUrl,
      });
      saveAccountServer(url, tailscaleSettings);
      await Promise.all([
        AppStorage.setServerUrl(url),
        SecureStorage.setCustomHeaders(headers),
        tailscaleSettings
          ? AppStorage.setTailscale(tailscaleSettings)
          : AppStorage.deleteTailscale(),
        AppStorage.setClientCertificate(certificate),
        followActiveServer(),
      ]);
      // A node an earlier, unfinished Tailscale connect left on the phone.
      if (!tailscaleSettings) void forgetGateway(null, activeNode());
      // Ones imported for tries that didn't connect.
      void forgetUnusedCertificates().catch(() => {});
    },
    [],
  );

  const saveClientCertificate = useCallback(
    async (certificate: ClientCertificate | null) => {
      setClientCertificateState(certificate);
      await AppStorage.setClientCertificate(certificate);
      void forgetUnusedCertificates().catch(() => {});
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

  const leaveSession = useCallback(() => {
    setToken(null);
    setUser(null);
    setExpiresAt(null);
    setAuthToken(null);
    setIsOidcSession(false);
    // Signing out ends any re-auth in progress. A prompt left open would sit
    // over the login screen, and the requests waiting on it would never settle.
    setSessionExpiredState(false);
    notifyReAuthResult(false);
  }, []);

  const setAuth = useCallback(
    async (newToken: string, newUser: User, newExpiresAt?: number) => {
      const account = accountForUser(newUser);
      const movesAccount = !!account && account.id !== activeAccountId();
      // Session Expired can take another user's SSO sign-in. Nothing of the
      // account that was open may carry over.
      const replacesSession = movesAccount && !!getAuthToken();
      try {
        if (replacesSession) {
          setIsSwitching(true);
          leaveSession();
          await forgetPlayback();
          queryClient.clear();
        }
        if (movesAccount) {
          await moveSignInTo(account);
          await openAccountSettings();
        }
        if (account?.isNew) {
          await copyLayoutsToNewAccount({ ...account, userId: newUser.id });
        }
        setToken(newToken);
        setUser(newUser);
        setAuthToken(newToken);
        if (newExpiresAt) setExpiresAt(newExpiresAt);
        markSignedIn(newUser);
        const saves: Promise<void>[] = [
          SecureStorage.setToken(newToken),
          SecureStorage.setUser(JSON.stringify(newUser)),
          SecureStorage.setLastActiveAt(Date.now()),
        ];
        if (newExpiresAt) saves.push(SecureStorage.setExpiresAt(newExpiresAt));
        await Promise.all(saves);
      } finally {
        if (replacesSession) setIsSwitching(false);
        sessionChanged("signedIn");
      }
    },
    [leaveSession],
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
    setOidcLogoutUrls((urls) =>
      urls.includes(logoutUrl) ? urls : [...urls, logoutUrl],
    );
  }, []);

  const finishOidcLogout = useCallback(() => {
    setOidcLogoutUrls((urls) => urls.slice(1));
  }, []);

  const leaveServer = useCallback(() => {
    setServerUrl(null);
    setTailscaleState(null);
    setClientCertificateState(null);
    setServerHealth(null);
    setBaseUrl("");
    setCustomHeaders({});
    setCustomHeadersState({});
    setRememberCreds(false);
    setBiometrics(false);
  }, []);

  /** Call once the last account has been left. */
  const openAccount = useCallback(
    async (activate: () => void) => {
      leaveServer();
      setUserRecoveryAttempted(false);
      const leftId = activeAccountId();
      activate();
      await followActiveServer();
      queryClient.clear();
      const [nextTailscale, nextCertificate] = await Promise.all([
        AppStorage.getTailscale(),
        AppStorage.getClientCertificate(),
      ]);
      if (
        !activeAccount() ||
        !needsGateway({
          tailscale: nextTailscale,
          certificate: nextCertificate,
        })
      ) {
        void stopGateway().catch(() => {});
      }
      if (!activeAccount()) {
        // iOS keeps the keychain when an app is deleted, so a new account can
        // find another's sign-in under its id.
        if (activeAccountId() !== leftId) {
          await Promise.all([
            AppStorage.deleteAccount(),
            SecureStorage.deleteAccount(),
          ]);
        }
        await openAccountSettings();
        return;
      }
      await openAccountSettings();
      await restoreAccount();
      if (!getAuthToken()) markSignedOut(activeAccountId());
      void refreshUser().then(() => setUserRecoveryAttempted(true));
    },
    [leaveServer, refreshUser, restoreAccount],
  );

  /** One at a time: a second tap mustn't open an account half left. */
  const isChangingAccount = useRef(false);
  const changeAccount = useCallback(
    async (change: () => Promise<void>, switching: boolean) => {
      if (isChangingAccount.current) return;
      isChangingAccount.current = true;
      if (switching) setIsSwitching(true);
      try {
        await change();
      } finally {
        isChangingAccount.current = false;
        setIsSwitching(false);
        sessionChanged(getAuthToken() ? "signedIn" : "signedOut");
      }
    },
    [],
  );

  const switchAccount = useCallback(
    async (id: string) => {
      if (id === activeAccountId()) return;
      await changeAccount(async () => {
        leaveSession();
        await putAwayPlayback();
        await openAccount(() => activateAccount(id));
      }, true);
    },
    [changeAccount, leaveSession, openAccount],
  );

  const addAccount = useCallback(
    () =>
      changeAccount(async () => {
        leaveSession();
        await putAwayPlayback();
        await openAccount(activateNewAccount);
      }, true),
    [changeAccount, leaveSession, openAccount],
  );

  const clearAuth = useCallback(
    async ({ stay = false }: { stay?: boolean } = {}) => {
      const next = stay ? null : nextSignedInAccount();
      await changeAccount(async () => {
        leaveSession();
        const id = activeAccountId();
        markSignedOut(id);
        await Promise.all([
          forgetPlayback(),
          // Staying is the same person signing back in, as after a new
          // password. The last account out takes a shared link with it.
          stay ? undefined : forgetDiscordLink(id, { shared: next === null }),
          SecureStorage.deleteToken(),
          SecureStorage.deleteUser(),
          SecureStorage.deleteExpiresAt(),
          AppStorage.deleteOidcSession(),
        ]);
        queryClient.clear();
        if (next) await openAccount(() => activateAccount(next.id));
      }, next !== null);
    },
    [changeAccount, leaveSession, openAccount],
  );

  const clearOtherAuth = useCallback(async () => {
    const signedIn = otherAccounts().filter((account) => account.signedIn);
    const logoutUrls = await Promise.all(signedIn.map(endOtherSession));
    logoutUrls.forEach((url) => {
      if (url) requestOidcLogout(url);
    });
  }, [requestOidcLogout]);

  const removeAccount = useCallback(
    async ({ startOver = false }: { startOver?: boolean } = {}) => {
      const next = startOver ? null : accountToReturnTo();
      await changeAccount(async () => {
        const id = activeAccountId();
        const { userId = null, node = null } = activeAccount() ?? {};
        const others = otherAccounts();
        const serverIsShared = others.some(
          (account) => account.serverId === activeServerId(),
        );
        leaveSession();
        leaveServer();
        const storedTailscale = await AppStorage.getTailscale();
        // Not awaited: it can take a while offline, and a later connect waits
        // for it anyway.
        if (!node || !others.some((account) => account.node === node)) {
          void (storedTailscale
            ? forgetGateway(storedTailscale)
            : forgetGateway(null, activeNode()));
        }
        await forgetPlayback();
        if (!serverIsShared) {
          await Promise.all([forgetPlayHistory(), forgetSavedLibrary()]);
        } else if (userId !== null) {
          await Promise.all([forgetPlayHistory(userId), forgetSavesOf(userId)]);
        }
        await Promise.all([
          forgetDateTimeFormat(),
          forgetDiscordLink(id, { shared: others.length === 0 }),
          AppStorage.deleteAccount(id),
          SecureStorage.deleteAccount(id),
          others.length === 0 ? SecureStorage.deleteLastActiveAt() : undefined,
        ]);
        dropAccount(id);
        void forgetUnusedCertificates().catch(() => {});
        await openAccount(() =>
          next ? activateAccount(next.id) : activateNewAccount(),
        );
        // Always switching: a server connected before this ends would go too.
      }, true);
    },
    [changeAccount, leaveServer, leaveSession, openAccount],
  );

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
      clientCertificate,
      customHeaders,
      token,
      user,
      isRestoring,
      isUserResolved:
        !isRestoring && (!token || !!user || userRecoveryAttempted),
      isSwitching,
      serverHealth,
      isOidcSession,
      pendingOidcLogoutUrl: oidcLogoutUrls[0] ?? null,
      rememberCredentials: rememberCreds,
      useBiometrics: biometrics,
      sessionExpired,
      accountSuspended,
      setServer,
      saveCustomHeaders,
      saveClientCertificate,
      setAuth,
      markOidcSession,
      requestOidcLogout,
      finishOidcLogout,
      switchAccount,
      addAccount,
      clearAuth,
      clearOtherAuth,
      removeAccount,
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
      clientCertificate,
      customHeaders,
      token,
      user,
      isRestoring,
      userRecoveryAttempted,
      serverHealth,
      isOidcSession,
      oidcLogoutUrls,
      isSwitching,
      rememberCreds,
      biometrics,
      sessionExpired,
      accountSuspended,
      setServer,
      saveCustomHeaders,
      saveClientCertificate,
      setAuth,
      markOidcSession,
      requestOidcLogout,
      finishOidcLogout,
      switchAccount,
      addAccount,
      clearAuth,
      clearOtherAuth,
      removeAccount,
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

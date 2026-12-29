import { AppStorage, SecureStorage } from "@/lib/storage";
import { sizedImageUrl } from "@/lib/image-sizes";
import { timeoutSignal } from "@/lib/timeout-signal";
import type { LoginResponse } from "@/lib/types/auth";
import { originOf } from "@/lib/url";
import { areClientCertificatesAvailable } from "@/modules/tailscale/client-certificates";
import { fetch } from "expo/fetch";

/**
 * Aurral's refusal for a suspended or disabled account, at login and in the
 * OIDC redirect. It carries no code, so the wording is the only signal, and a
 * 403 from a reverse proxy must not read as a suspension.
 */
const ACCOUNT_SUSPENDED_MESSAGE = "This account has been suspended or disabled";

export function isAccountSuspendedMessage(message: string) {
  return message === ACCOUNT_SUSPENDED_MESSAGE;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public body?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }

  get isNetworkError() {
    return this.status === 0;
  }

  /** The session is valid, but signed in too long ago for this route. */
  get isReauthRequired() {
    return this.status === 401 && this.errorLabel === "reauth_required";
  }

  /** `/auth/reauth` refused an account that only signs in with SSO. */
  get isNoLocalPassword() {
    return this.status === 400 && this.errorLabel === "no_local_password";
  }

  get isAccountSuspended() {
    return this.status === 403 && isAccountSuspendedMessage(this.message);
  }

  /**
   * Why the app's own gateway refused the request, as when the server didn't
   * take the client certificate. Undefined for anything else.
   */
  get gatewayRefusal(): GatewayRefusal | undefined {
    return this.status === 0 && typeof this.body === "object" && this.body
      ? (this.body as { gateway?: GatewayRefusal }).gateway
      : undefined;
  }

  /**
   * The server, or the proxy in front of it, wants a client certificate
   * (mTLS) and got none, or refused the one it got, or the phone couldn't
   * show it.
   */
  get certificateProblem(): CertificateProblem | undefined {
    switch (this.gatewayRefusal) {
      case "certificate-needed":
        return "needed";
      case "certificate-refused":
        return "refused";
      case "certificate-unavailable":
        return "unavailable";
    }
    return this.status === 400 && typeof this.body === "object" && this.body
      ? (this.body as { certificate?: CertificateProblem }).certificate
      : undefined;
  }

  /** A code some routes add beside the message, such as `LINK_NOT_FOUND`. */
  get errorCode(): string | undefined {
    const code =
      typeof this.body === "object" && this.body !== null
        ? (this.body as { code?: unknown }).code
        : undefined;
    return typeof code === "string" ? code : undefined;
  }

  private get errorLabel() {
    return typeof this.body === "object" && this.body !== null
      ? (this.body as { error?: unknown }).error
      : undefined;
  }
}

type RequestConfig = {
  params?: Record<string, unknown>;
  signal?: AbortSignal;
  /** Per-request timeout in ms; defaults to `defaultTimeoutMs`. */
  timeout?: number;
  /** Sends the body as it is, bytes such as an image, under this type. */
  contentType?: string;
  _retried?: boolean;
};

let baseURL = "";
let authToken: string | null = null;
let customHeaders: Record<string, string> = {};
let onSessionExpired: (() => void) | null = null;
let onAccountSuspended: (() => void) | null = null;
let onAuthRefreshed:
  ((token: string, userJson: string, expiresAt: number) => void) | null = null;
let reAuthPromise: Promise<boolean> | null = null;
let resolveModalReAuth: ((success: boolean) => void) | null = null;
/**
 * Goes up each time an account is left, signed in or not. An answer to a
 * request from before says nothing about the account open now.
 */
let sessionCount = 0;
const defaultTimeoutMs = 60_000;
const MAX_ETAG_ENTRIES = 128;
const etagCache = new Map<string, { etag: string; data: unknown }>();

function readEtagCache(key: string) {
  const entry = etagCache.get(key);
  if (!entry) return undefined;
  etagCache.delete(key);
  etagCache.set(key, entry);
  return entry;
}

function writeEtagCache(key: string, etag: string, data: unknown) {
  etagCache.delete(key);
  etagCache.set(key, { etag, data });
  if (etagCache.size > MAX_ETAG_ENTRIES) {
    const oldest = etagCache.keys().next().value;
    if (oldest !== undefined) etagCache.delete(oldest);
  }
}

export function setBaseUrl(url: string) {
  const next = url ? `${url}/api` : "";
  if (next !== baseURL) etagCache.clear();
  baseURL = next;
}

/**
 * The app's gateway marks the 502 it sends when it can't reach the server
 * (gateway/proxy.go), with the reason: what a direct connection meets as a
 * network error, not an answer from Aurral.
 */
const GATEWAY_HEADER = "X-Pocket-Gateway";

export type GatewayRefusal =
  | "needs-login"
  | "unreachable"
  | "server-unreachable"
  | "certificate-needed"
  | "certificate-unavailable"
  | "certificate-refused"
  | "server-untrusted";

export type CertificateProblem = "needed" | "refused" | "unavailable";

const CERTIFICATE_NEEDED = areClientCertificatesAvailable
  ? "This server asks for a client certificate. Add one in Settings › Server."
  : "This server asks for a client certificate, which this copy of Aurral Pocket can’t send.";

/**
 * nginx finishes the TLS handshake whatever the client certificate, then
 * answers 400 with one of these pages.
 */
const NGINX_CERTIFICATE_PAGES: [RegExp, CertificateProblem, string][] = [
  [
    /<title>400 No required SSL certificate was sent<\/title>/,
    "needed",
    CERTIFICATE_NEEDED,
  ],
  [
    /<title>400 The SSL certificate error<\/title>/,
    "refused",
    "The server refused your client certificate. Check that it’s still valid, or choose another in Settings › Server.",
  ],
];

const GATEWAY_REFUSALS: Partial<Record<GatewayRefusal, string>> = {
  "needs-login":
    "Tailscale needs you to sign in again. Go to Settings › Server.",
  unreachable: "Unable to reach server over Tailscale. Check your connection.",
  "certificate-needed": CERTIFICATE_NEEDED,
  "certificate-unavailable":
    "Aurral Pocket can’t use your client certificate. Choose it again in Settings › Server.",
  "certificate-refused":
    "The server refused your client certificate. Check that it’s still valid, or choose another in Settings › Server.",
  "server-untrusted":
    "The server’s certificate isn’t trusted on this phone. Install its certificate authority in the phone’s settings.",
};

export function getServerUrl(): string {
  return baseURL.replace(/\/api\/?$/, "");
}

/**
 * Headers the user added for a reverse proxy in front of Aurral, such as a
 * Cloudflare Access service token.
 */
export function setCustomHeaders(headers: Record<string, string>) {
  customHeaders = headers;
  etagCache.clear();
}

/**
 * Only the server's own origin gets them, so a proxy secret never reaches
 * Deezer, MusicBrainz or a sign-in provider.
 */
export function customHeadersFor(url: string): Record<string, string> {
  if (!baseURL || Object.keys(customHeaders).length === 0) return {};
  return originOf(url) === originOf(baseURL) ? { ...customHeaders } : {};
}

function toImageSource(
  uri: string,
  headers: Record<string, string>,
): ServerImageSource {
  return Object.keys(headers).length > 0 ? { uri, headers } : { uri };
}

/**
 * For an absolute URL that may be the server's own, such as an image-proxy
 * cover from the MBID lookup.
 */
export function imageSource(uri: string, pixels?: number): ServerImageSource {
  const sized = pixels ? sizedImageUrl(uri, pixels) : uri;
  return toImageSource(sized, customHeadersFor(sized));
}

function absolutizeServerPath(urlOrPath: string): string {
  if (!urlOrPath.startsWith("/")) return urlOrPath;
  return `${getServerUrl()}${urlOrPath}`;
}

export function absolutizeImageUrl(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  if (raw.startsWith("/")) return absolutizeServerPath(raw);
  return raw.replace(/^http:\/\//, "https://");
}

export type ServerImageSource = {
  uri: string;
  headers?: Record<string, string>;
  cacheKey?: string;
};

/**
 * An expo-image source for artwork the Aurral server serves, such as an
 * album's `coverUrl`. The token goes in a header, not the URL, because the
 * URL is expo-image's cache key. Only a server-relative path gets it, so the
 * token never reaches another host.
 */
export function serverImageSource(
  raw: string | null | undefined,
  pixels?: number,
): ServerImageSource | null {
  if (!raw) return null;
  if (!raw.startsWith("/")) {
    return imageSource(absolutizeImageUrl(raw)!, pixels);
  }
  if (!baseURL) return null;
  const resolved = absolutizeImageUrl(raw)!;
  const uri = pixels ? sizedImageUrl(resolved, pixels) : resolved;
  const headers = customHeadersFor(uri);
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  return toImageSource(uri, headers);
}

/** The widths Aurral resizes artwork to, in pixels. */
const ARTWORK_WIDTHS = [128, 256, 512];

/**
 * An artist's photo as the Aurral web app loads it: the Library's own copy
 * for a Library artist, otherwise a redirect to the metadata's photo. An image
 * loader sends a request's headers on to the host it's redirected to, so the
 * token goes in the URL and nothing goes in headers. Null when the server
 * needs headers to be reached, such as behind Cloudflare Access, and while
 * signed out. The width rounds up to a size Aurral makes; a bigger image
 * loads whole.
 */
export function artistImageSource(
  mbid: string,
  pixels: number,
): ServerImageSource | null {
  if (Object.keys(customHeaders).length > 0) return null;
  const width = ARTWORK_WIDTHS.find((size) => size >= pixels);
  const path = `/artists/${encodeURIComponent(mbid)}/image`;
  const params = width ? { w: width } : undefined;
  const uri = buildAuthenticatedUrl(path, params);
  if (!uri) return null;
  // Keep expo-image's cache valid across session token renewals.
  return { uri, cacheKey: buildUrl(path, params) };
}

/**
 * An artwork URL that authenticates itself, for a reader that cannot send
 * headers: the engine fetches the lock screen's image with a plain request.
 * Aurral accepts the token on its artwork routes. Anything that shows the image
 * in the app should use serverImageSource, which keeps the token out of the
 * cache key. Only a server-relative path gets the token.
 */
export function authenticatedImageUrl(
  raw: string | null | undefined,
  pixels?: number,
): string | null {
  if (!raw) return null;
  if (!raw.startsWith("/")) {
    const resolved = absolutizeImageUrl(raw)!;
    return pixels ? sizedImageUrl(resolved, pixels) : resolved;
  }
  if (!authToken || !baseURL) return null;
  const resolved = absolutizeImageUrl(raw)!;
  const uri = pixels ? sizedImageUrl(resolved, pixels) : resolved;
  return buildUrl(uri, { token: authToken });
}

/**
 * A clip URL the engine can play without headers. A server path gets the
 * session token, which `/api/deezer/preview?artist=&track=` answers 401
 * without; another host never does. Null while signed out.
 */
export function authenticatedClipUrl(raw: string): string | null {
  if (!raw.startsWith("/")) return raw;
  if (!authToken || !baseURL) return null;
  return buildUrl(absolutizeServerPath(raw), { token: authToken });
}

export function setAuthToken(token: string | null) {
  if (token !== authToken) etagCache.clear();
  authToken = token;
  if (token) return;
  sessionCount += 1;
  // The next account's own 401 mustn't wait on the last one's sign-in.
  reAuthPromise = null;
}

/**
 * For work that can outlast the account it began under, such as a sign-in on a
 * slow server: changed since, the result belongs to an account already left.
 */
export function currentSession(): number {
  return sessionCount;
}

export function getAuthToken(): string | null {
  return authToken;
}

/**
 * Build an absolute URL that authenticates itself. The audio engine plays a
 * URL and cannot attach an Authorization header, so the session token travels
 * in the query string — the same way the Aurral web player streams. Returns
 * null when the token or the server address is missing, so a caller never
 * hands the engine a URL the server answers with 401.
 */
export function buildAuthenticatedUrl(
  path: string,
  params?: Record<string, unknown>,
): string | null {
  if (!authToken || !baseURL) return null;
  return buildUrl(path, { ...params, token: authToken });
}

export function setOnSessionExpired(cb: (() => void) | null) {
  onSessionExpired = cb;
}

export function setOnAccountSuspended(cb: (() => void) | null) {
  onAccountSuspended = cb;
}

export function setOnAuthRefreshed(
  cb: ((token: string, userJson: string, expiresAt: number) => void) | null,
) {
  onAuthRefreshed = cb;
}

/**
 * Resolve the pending re-auth promise when the user finishes (or abandons)
 * the session-expired modal. Requests paused on the 401 will retry on
 * success = true, or reject with 401 on success = false.
 */
export function notifyReAuthResult(success: boolean) {
  resolveModalReAuth?.(success);
}

function buildUrl(path: string, params?: Record<string, unknown>): string {
  const root = path.startsWith("http") ? path : `${baseURL}${path}`;
  if (!params) return root;
  const entries = Object.entries(params).filter(
    ([, v]) => v !== undefined && v !== null,
  );
  if (entries.length === 0) return root;
  const qs = entries
    .map(
      ([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`,
    )
    .join("&");
  return `${root}${root.includes("?") ? "&" : "?"}${qs}`;
}

async function attemptSilentReAuth(
  session: number,
): Promise<"refreshed" | "suspended" | "failed"> {
  // Signing out or switching accounts meanwhile stands.
  if (session !== sessionCount) return "failed";
  try {
    const creds = await SecureStorage.getCredentials();
    if (!creds || session !== sessionCount) return "failed";

    const data = await request<LoginResponse>("POST", "/auth/login", creds);
    if (session !== sessionCount) return "failed";

    authToken = data.token;
    const userJson = JSON.stringify(data.user);
    await Promise.all([
      SecureStorage.setToken(data.token),
      SecureStorage.setUser(userJson),
      SecureStorage.setExpiresAt(data.expiresAt),
    ]);
    if (session !== sessionCount) return "failed";
    onAuthRefreshed?.(data.token, userJson, data.expiresAt);
    return "refreshed";
  } catch (error) {
    return error instanceof ApiError &&
      error.isAccountSuspended &&
      session === sessionCount
      ? "suspended"
      : "failed";
  }
}

/**
 * Whether a 401 means the session is gone, so signing in again can recover the
 * request. Three don't:
 *
 * - `/auth/login` means a wrong password. Going on would pop the re-auth modal
 *   over the login screen, with no user and a Continue button that does nothing.
 * - `/auth/logout` means the session has already ended, which is what the
 *   caller wanted. A password change deletes it just before this call.
 * - `reauth_required` means the session is fine but not recent. The caller
 *   confirms the password with `/auth/reauth` instead.
 */
function isLostSession(error: ApiError, path: string) {
  return (
    error.status === 401 &&
    path !== "/auth/login" &&
    path !== "/auth/logout" &&
    !error.isReauthRequired
  );
}

/** Sends the request again once signed back in. Throws when it can't. */
async function handle401<T>(
  method: string,
  path: string,
  body: unknown,
  config: RequestConfig,
  session: number,
): Promise<T> {
  // An answer that arrived after sign-out, or after switching accounts, has no
  // session to recover.
  if (!authToken || session !== sessionCount) throw sessionExpired();

  if (!reAuthPromise) {
    const attempt = (async () => {
      // An SSO account has no password to sign in with. One saved beside its
      // session came from an earlier account, and would switch to that one.
      if (
        (await SecureStorage.getRememberCredentials()) &&
        !(await AppStorage.getOidcSession())
      ) {
        const outcome = await attemptSilentReAuth(session);
        if (outcome === "refreshed") return true;
        if (outcome === "suspended") {
          onAccountSuspended?.();
          return false;
        }
      }
      // With no screen up, as when Siri wakes the app, no modal can open, and
      // waiting for one would hold this request and every later 401.
      if (session !== sessionCount || !onSessionExpired) return false;
      // Silent path unavailable or failed — open the modal and wait for the
      // user to finish re-auth (password or Face ID → setAuth → notify).
      const modalPromise = new Promise<boolean>((resolve) => {
        resolveModalReAuth = resolve;
      });
      onSessionExpired?.();
      return modalPromise;
    })().finally(() => {
      // Another account's may have started since.
      if (reAuthPromise !== attempt) return;
      reAuthPromise = null;
      resolveModalReAuth = null;
    });
    reAuthPromise = attempt;
  }

  const success = await reAuthPromise;
  if (success && session === sessionCount) {
    return request<T>(method, path, body, { ...config, _retried: true });
  }
  throw sessionExpired();
}

function sessionExpired() {
  return new ApiError(401, "Session expired");
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  config: RequestConfig = {},
): Promise<T> {
  const session = sessionCount;
  const url = buildUrl(path, config.params);
  const cacheKey = method === "GET" ? `${session}:${url}` : null;
  const cached = cacheKey ? readEtagCache(cacheKey) : undefined;
  const headers: Record<string, string> = {
    ...customHeadersFor(url),
    "Content-Type": config.contentType ?? "application/json",
  };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  if (cached && !headers["If-None-Match"]) {
    headers["If-None-Match"] = cached.etag;
  }

  // The timeout runs until the body is read, which can stall after the headers.
  const timeout = timeoutSignal(
    config.timeout ?? defaultTimeoutMs,
    config.signal,
  );
  let response: Response;
  let text: string;
  try {
    response = await fetch(url, {
      method,
      headers,
      body:
        body === undefined
          ? undefined
          : config.contentType
            ? (body as BodyInit)
            : JSON.stringify(body),
      signal: timeout.signal,
    });
    if (response.status === 304 && cached) {
      return cached.data as T;
    }
    text = await response.text();
  } catch {
    throw new ApiError(0, "Unable to reach server. Check your connection.");
  } finally {
    timeout.clear();
  }

  const gateway =
    response.status === 502 ? response.headers.get(GATEWAY_HEADER) : null;
  if (gateway) {
    throw new ApiError(
      0,
      GATEWAY_REFUSALS[gateway as GatewayRefusal] ??
        "Unable to reach server. Check your connection.",
      { gateway },
    );
  }

  let parsed: unknown = undefined;
  let jsonParseFailed = false;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      jsonParseFailed = true;
    }
  }

  if (!response.ok) {
    const certificatePage =
      response.status === 400
        ? NGINX_CERTIFICATE_PAGES.find(([page]) => page.test(text))
        : undefined;
    if (certificatePage) {
      const [, certificate, message] = certificatePage;
      throw new ApiError(400, message, { certificate });
    }
    const errorBody =
      typeof parsed === "object" && parsed !== null
        ? (parsed as { error?: string; message?: string })
        : undefined;
    // Aurral puts the detail in `message` and a short label or code in
    // `error`: a validation failure is `{ error: "Invalid request", message }`.
    // Codes such as `reauth_required` stay readable on `body`.
    const msg = errorBody?.message || errorBody?.error || response.statusText;
    const error = new ApiError(response.status, msg, parsed ?? text);
    if (isLostSession(error, path) && !config._retried) {
      return handle401<T>(method, path, body, config, session);
    }
    throw error;
  }

  // 200 with a non-JSON body almost always means a reverse proxy (Cloudflare
  // challenge page, Nginx error page, captive portal) intercepted the request.
  // Surface it as an error instead of letting `undefined as T` flow downstream.
  if (jsonParseFailed) {
    throw new ApiError(
      response.status,
      diagnoseUnexpectedResponse(text, response.headers),
      text,
    );
  }

  if (cacheKey && session === sessionCount) {
    const etag = response.headers?.get?.("etag");
    if (etag) writeEtagCache(cacheKey, etag, parsed);
  }

  return parsed as T;
}

// Cloudflare's Bot Fight Mode / Browser Integrity Check / Managed Challenge
// returns a 200 + HTML challenge page to non-browser clients by default —
// breaking mobile apps while the web UI continues to work because browsers
// pass the JS challenge invisibly. Cloudflare's own docs confirm SBFM blocks
// tunnel traffic unless reconfigured, and Nextcloud's support forum reports
// the same failure mode for their mobile app. Identifying the cause in the
// error message saves the user from a forty-tab debugging session.
//
// Refs:
//   https://developers.cloudflare.com/bots/get-started/super-bot-fight-mode/
//   https://help.nextcloud.com/t/cloudflare-dns-proxy-breaks-mobile-app-login-flow-specifically/227409/2
function diagnoseUnexpectedResponse(
  text: string,
  headers: { get(name: string): string | null },
): string {
  const isCloudflare =
    !!headers.get("cf-ray") ||
    (headers.get("server")?.toLowerCase().includes("cloudflare") ?? false) ||
    /\bcloudflare\b/i.test(text);

  if (isCloudflare) {
    const isChallenge =
      /just a moment|attention required|checking your browser|managed[_ -]challenge|cf-?chl|turnstile/i.test(
        text,
      );
    if (isChallenge) {
      return "Cloudflare is challenging the request. In your Cloudflare dashboard, disable Bot Fight Mode or add a WAF Skip rule for /api/*.";
    }
    return "Blocked by Cloudflare. Check Security → Events in your Cloudflare dashboard for the rule that fired.";
  }

  return "Server returned a non-JSON response. Check your reverse proxy logs.";
}

export const api = {
  get: <T>(path: string, config?: RequestConfig) =>
    request<T>("GET", path, undefined, config),
  post: <T>(path: string, body?: unknown, config?: RequestConfig) =>
    request<T>("POST", path, body, config),
  put: <T>(path: string, body?: unknown, config?: RequestConfig) =>
    request<T>("PUT", path, body, config),
  patch: <T>(path: string, body?: unknown, config?: RequestConfig) =>
    request<T>("PATCH", path, body, config),
  delete: <T>(path: string, config?: RequestConfig) =>
    request<T>("DELETE", path, undefined, config),
  get defaults() {
    return { baseURL };
  },
};

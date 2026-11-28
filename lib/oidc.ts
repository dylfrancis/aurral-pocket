import type { OidcSession, User } from "@/lib/types/auth";
import { originOf } from "@/lib/url";

/**
 * OpenID Connect sign-in against an Aurral server.
 *
 * Aurral's flow is built for its own web frontend:
 *
 *   1. `GET /api/auth/oidc/login` sets an HttpOnly cookie, then redirects to
 *      the identity provider.
 *   2. The provider returns to `<server>/sso/callback`, the URI the server
 *      registers with it. Pocket registers nothing.
 *   3. The server checks the cookie, mints a single-use code good for 60
 *      seconds, and redirects to `<server>/sso/complete#code=...`.
 *   4. `POST /api/auth/oidc/exchange` trades the code for a session, and only
 *      accepts a request carrying the same cookie.
 *
 * Pocket's step 1 carries `app_redirect` and a PKCE challenge, so step 3
 * redirects to `aurralpocket://sso#code=...` instead, and the app's HTTP client
 * makes the exchange with the verifier in place of the cookie. It runs in one
 * of two places:
 *
 * - The system auth browser, which can run a provider's passkeys.
 * - A WebView, for a server behind a proxy that wants custom headers, which the
 *   auth browser can't send, or one reached through the app's Tailscale node,
 *   whose redirects only the WebView can steer. The WebView stops at the
 *   redirect to the app, so Aurral's web frontend never loads in it.
 */

const LOGIN_PATH = "/api/auth/oidc/login";
const CALLBACK_PATH = "/sso/callback";

/** The one app redirect Aurral accepts for pocket. */
export const OIDC_APP_REDIRECT = "aurralpocket://sso";

export type OidcCompletion =
  { kind: "code"; code: string } | { kind: "error"; message: string };

// React Native's `URL` does not parse, so every helper here works on strings.
function pathOf(url: string): string {
  const trimmed = url.trim();
  const rest = trimmed.slice(originOf(trimmed).length);
  const path = rest.split(/[?#]/)[0];
  return path || "/";
}

function readParam(source: string, name: string): string | null {
  for (const pair of source.split("&")) {
    if (!pair) continue;
    const separator = pair.indexOf("=");
    const rawKey = separator === -1 ? pair : pair.slice(0, separator);
    if (decodeParam(rawKey) !== name) continue;
    return separator === -1 ? "" : decodeParam(pair.slice(separator + 1));
  }
  return null;
}

function decodeParam(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, " "));
  } catch {
    return value;
  }
}

export function buildOidcLoginUrl(serverUrl: string): string {
  return `${serverUrl.replace(/\/+$/, "")}${LOGIN_PATH}`;
}

export function buildOidcAppLoginUrl(
  serverUrl: string,
  codeChallenge: string,
): string {
  const query = `app_redirect=${encodeURIComponent(OIDC_APP_REDIRECT)}&code_challenge=${codeChallenge}`;
  return `${buildOidcLoginUrl(serverUrl)}?${query}`;
}

/** True for the auth browser's return to the app, which is no screen. */
export function isOidcAppRedirectUrl(url: string): boolean {
  return url === OIDC_APP_REDIRECT || /^aurralpocket:\/\/sso[?#/]/.test(url);
}

/**
 * The gateway's copy of the provider's redirect back to Aurral, or null for any
 * other URL. The sign-in cookie lives on the gateway's origin, whose root
 * serves the server's base path.
 */
export function gatewayCallbackUrl(
  gatewayUrl: string,
  url: string,
): string | null {
  if (!gatewayUrl || !url) return null;
  if (originOf(url) === originOf(gatewayUrl)) return null;
  if (!pathOf(url).replace(/\/+$/, "").endsWith(CALLBACK_PATH)) return null;
  const trimmed = url.trim();
  const restAt = trimmed.search(/[?#]/);
  const rest = restAt === -1 ? "" : trimmed.slice(restAt);
  return `${gatewayUrl.replace(/\/+$/, "")}${CALLBACK_PATH}${rest}`;
}

/** Aurral puts the outcome in the fragment; read the query too, for forks. */
export function readOidcCompletion(url: string): OidcCompletion | null {
  const hashAt = url.indexOf("#");
  const fragment = hashAt === -1 ? "" : url.slice(hashAt + 1);
  const queryAt = url.indexOf("?");
  const query =
    queryAt === -1
      ? ""
      : url.slice(queryAt + 1, hashAt === -1 ? undefined : hashAt);

  const code = readParam(fragment, "code") || readParam(query, "code");
  if (code) return { kind: "code", code };

  const error = readParam(fragment, "error") || readParam(query, "error");
  if (error) return { kind: "error", message: error };

  return null;
}

function isUser(value: unknown): value is User {
  if (typeof value !== "object" || value === null) return false;
  const user = value as Record<string, unknown>;
  return (
    typeof user.id === "number" &&
    typeof user.username === "string" &&
    (user.role === "admin" || user.role === "user")
  );
}

/** Checks an exchange response's shape before it becomes a session. */
export function parseOidcSession(value: unknown): OidcSession | null {
  if (typeof value !== "object" || value === null) return null;
  const session = value as Record<string, unknown>;
  if (typeof session.token !== "string" || !session.token) return null;
  if (typeof session.expiresAt !== "number") return null;
  if (!isUser(session.user)) return null;
  return {
    token: session.token,
    expiresAt: session.expiresAt,
    user: session.user,
  };
}

/** Guards a URL that came from server configuration before the WebView opens it. */
export function isHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url.trim());
}

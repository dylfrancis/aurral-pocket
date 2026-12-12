import { activeAccountId } from "@/lib/account-scope";
import { accountsReady } from "@/lib/accounts";
import {
  getServerUrl,
  setAuthToken,
  setBaseUrl,
  setCustomHeaders,
} from "@/lib/api/client";
import { createListeners } from "@/lib/listeners";
import { setSavedLibraryUser } from "@/lib/offline/saved-library";
import { startPlayHistory } from "@/lib/player/play-history";
import { AppStorage, INACTIVITY_RESET_MS, SecureStorage } from "@/lib/storage";
import { needsGateway, type GatewayRoute } from "@/lib/gateway-route";
import { isTailscaleAvailable, startGateway } from "@/lib/tailscale";

/**
 * The signed-in account, with the API client and saved music ready for it, or
 * null when signed out or the phone hasn't been unlocked since it started.
 * When Siri or a car wakes the app, no screen mounts the auth provider, so
 * this reads the session itself.
 */
export async function headlessSession(): Promise<{
  accountId: string;
  userId: number;
} | null> {
  await accountsReady();
  const accountId = activeAccountId();
  const [
    serverUrl,
    token,
    userJson,
    headers,
    lastActive,
    tailscale,
    certificate,
  ] = await Promise.all([
    AppStorage.getServerUrl(),
    SecureStorage.getToken(),
    SecureStorage.getUser(),
    SecureStorage.getCustomHeaders(),
    SecureStorage.getLastActiveAt(),
    AppStorage.getTailscale(),
    AppStorage.getClientCertificate(),
  ]);
  if (!serverUrl || !token) return null;
  // The provider resets an app left this long, once a screen opens.
  if (lastActive && Date.now() - lastActive > INACTIVITY_RESET_MS) return null;
  const userId = userIdOf(userJson);
  if (userId === null) return null;

  // Before the check, so two wakes can't both pass it while the gateway starts.
  const baseUrl = await gatewayOrServer(serverUrl, { tailscale, certificate });
  // Another account was opened meanwhile.
  if (accountId !== activeAccountId()) return null;
  if (!getServerUrl()) {
    setBaseUrl(baseUrl);
    setCustomHeaders(headers);
    setAuthToken(token);
    void SecureStorage.setLastActiveAt(Date.now());
    // No screen reports plays yet. The app layout's start replaces this one.
    startPlayHistory(userId);
  }
  await setSavedLibraryUser(userId);
  return { accountId, userId };
}

/**
 * The gateway, for a server reached through the app's own Tailscale node or
 * with a client certificate. If it won't start, the server itself, which
 * works only on the tailnet or without a certificate.
 */
async function gatewayOrServer(
  serverUrl: string,
  route: GatewayRoute,
): Promise<string> {
  if (!needsGateway(route) || !isTailscaleAvailable) return serverUrl;
  try {
    return await startGateway(serverUrl, route);
  } catch {
    return serverUrl;
  }
}

/** What the auth provider just stored. */
export type SessionChange = "signedIn" | "renewed" | "signedOut";

const changeListeners = createListeners<[change: SessionChange]>();

/**
 * Hear when the phone signs in, renews its token or signs out, once storage
 * holds the change: read any sooner, headlessSession would find the old
 * session. Returns unsubscribe.
 */
export function onSessionChanged(
  listener: (change: SessionChange) => void,
): () => void {
  return changeListeners.add(listener);
}

/**
 * Called by the auth provider once a change is stored. A listener that throws
 * is skipped, so it can't fail the sign-in or sign-out.
 */
export function sessionChanged(change: SessionChange): void {
  changeListeners.emit(change);
}

function userIdOf(userJson: string | null): number | null {
  if (!userJson) return null;
  try {
    const user: unknown = JSON.parse(userJson);
    const id = (user as { id?: unknown } | null)?.id;
    return typeof id === "number" ? id : null;
  } catch {
    return null;
  }
}

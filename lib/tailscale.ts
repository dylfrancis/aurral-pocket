import { useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import * as WebBrowser from "expo-web-browser";

import { IS_ANDROID } from "@/constants/platform";
import { FIRST_ACCOUNT_ID, activeAccountId } from "@/lib/account-scope";
import { currentSession, setBaseUrl } from "@/lib/api/client";
import type { GatewayRoute } from "@/lib/gateway-route";
import { createListeners } from "@/lib/listeners";
import type { TailscaleSettings } from "@/lib/types/tailscale";
import {
  addTailscaleStatusListener,
  closeBrowserTab,
  forgetTailscale,
  getTailscaleStatus,
  isTailscaleAvailable,
  signInTailscale,
  startNativeGateway,
  stopTailscale,
  type TailscaleStatus,
} from "@/modules/tailscale";

export { isTailscaleAvailable };

// Fixed, so URLs the player saved stay valid from one launch to the next.
export const GATEWAY_PORT = 47862;
/** Nodes past this many share ports, so no port runs past the last one. */
const NODE_PORT_COUNT = 1000;
const HOSTNAME = "aurral-pocket";

// An auth key signs the node in on its own; Tailscale's sign-in page only
// opens when it hasn't within this long.
const AUTH_KEY_GRACE_MS = 10_000;
// After the sign-in page closes, the node may take a moment to come up.
const SIGN_IN_SETTLE_MS = 10_000;
const CONNECT_TIMEOUT_MS = 5 * 60_000;
// How long Tailscale has to send a sign-in page once asked for one.
const SIGN_IN_PAGE_TIMEOUT_MS = 15_000;

let status: TailscaleStatus = { state: "Off" };
const statusListeners = createListeners();
let subscribed = false;

type Gateway = {
  serverUrl: string;
  /** Null for a gateway without a tailnet. */
  node: string | null;
  certificate: string | null;
  port: number;
};

let runningGateway: Gateway | null = null;
// Forgetting a node no saved server names still logs out of its last control
// server.
let lastControlURL: string | undefined;
/** `runningGateway` as a stable snapshot for useSyncExternalStore. */
let gatewaySnapshot: { serverUrl: string; url: string } | null = null;

function setRunningGateway(next: Gateway | null) {
  runningGateway = next;
  gatewaySnapshot = next
    ? { serverUrl: next.serverUrl, url: loopbackUrl(next.port) }
    : null;
}

// Starting, stopping and forgetting share the node's keys, so they run one at
// a time: a connect right after Remove Account waits for the forget.
let pending: Promise<unknown> = Promise.resolve();

function serially<T>(task: () => Promise<T>): Promise<T> {
  const result = pending.then(task, task);
  pending = result.catch(() => {});
  return result;
}

function loopbackUrl(port: number) {
  return `http://127.0.0.1:${port}`;
}

// A sign-in page the app opened is still up. iOS answers when the page
// closes; Android answers as soon as its Custom Tab opens, so there the tab
// counts as up until the app is back in front.
let signInPageOpen = false;

function openSignInPage(url: string): Promise<WebBrowser.WebBrowserResult> {
  signInPageOpen = true;
  return WebBrowser.openBrowserAsync(url).then(
    (result) => {
      if (result.type === "opened") untilBackInFront();
      else signInPageOpen = false;
      return result;
    },
    (error: unknown) => {
      signInPageOpen = false;
      throw error;
    },
  );
}

function untilBackInFront() {
  let leftApp = false;
  const subscription = AppState.addEventListener("change", (next) => {
    if (next !== "active") {
      leftApp = true;
      return;
    }
    if (!leftApp) return;
    signInPageOpen = false;
    subscription.remove();
  });
}

function setStatus(next: TailscaleStatus) {
  const was = status.state;
  status = next;
  // Back on the tailnet: a sign-in page the app opened has nothing left to
  // show.
  if (next.state === "Running" && was !== "Running" && signInPageOpen) {
    dismissSignIn();
  }
  statusListeners.emit();
}

function onStatus(next: TailscaleStatus) {
  // The port was taken when the listener reopened, so requests from now on
  // go to the new one. URLs already handed out still point at the old one.
  if (runningGateway && next.port && next.port !== runningGateway.port) {
    setRunningGateway({ ...runningGateway, port: next.port });
    setBaseUrl(loopbackUrl(next.port));
  }
  setStatus(next);
}

function listen() {
  if (subscribed) return;
  subscribed = addTailscaleStatusListener(onStatus) !== null;
}

export function getTailscaleStatusSnapshot(): TailscaleStatus {
  return status;
}

export function subscribeToTailscaleStatus(listener: () => void): () => void {
  return statusListeners.add(listener);
}

export function useTailscaleStatus(): TailscaleStatus {
  return useSyncExternalStore(
    subscribeToTailscaleStatus,
    getTailscaleStatusSnapshot,
  );
}

/**
 * Calls back each time the node gets back on the tailnet, as after signing in
 * again. Returns a function to stop.
 */
export function onBackOnTailnet(callback: () => void): () => void {
  let was = status.state;
  return subscribeToTailscaleStatus(() => {
    const now = status.state;
    if (now === "Running" && was !== "Running") callback();
    was = now;
  });
}

/** onBackOnTailnet for a screen whose load failed while it was off. */
export function useWhenBackOnTailnet(callback: () => void, enabled = true) {
  useEffect(
    () => (enabled ? onBackOnTailnet(callback) : undefined),
    [callback, enabled],
  );
}

export function gatewayUrlFor(serverUrl: string | null): string | null {
  if (!runningGateway || !serverUrl || runningGateway.serverUrl !== serverUrl)
    return null;
  return loopbackUrl(runningGateway.port);
}

function getGatewaySnapshot() {
  return gatewaySnapshot;
}

/** gatewayUrlFor, kept current as the gateway starts, stops or moves port. */
export function useGatewayUrl(serverUrl: string | null): string | null {
  const gateway = useSyncExternalStore(
    subscribeToTailscaleStatus,
    getGatewaySnapshot,
  );
  return gateway && gateway.serverUrl === serverUrl ? gateway.url : null;
}

export function isGatewayRunning(): boolean {
  return runningGateway !== null;
}

/**
 * Resolves with the API client's base URL once the loopback port is open, before
 * the node is on the tailnet. An auth key is only read the first time.
 */
export function startGateway(
  serverUrl: string,
  route: GatewayRoute,
  authKey?: string,
): Promise<string> {
  return serially(async () => {
    listen();
    if (
      runningGateway &&
      (runningGateway.serverUrl !== serverUrl ||
        runningGateway.node !== nodeOf(route.tailscale) ||
        runningGateway.certificate !== (route.certificate?.id ?? null))
    ) {
      await stopRunning();
    }
    return start(serverUrl, route, authKey);
  });
}

function nodeOf(settings: TailscaleSettings | null): string | null {
  return settings ? (settings.node ?? FIRST_ACCOUNT_ID) : null;
}

/**
 * Each node has a port of its own, and so does each account reaching its
 * server with a certificate alone. Covers are cached by URL, and on one port
 * two servers' covers would have the same one.
 */
function portFor(account: string): number {
  return GATEWAY_PORT + ((Number(account) - 1) % NODE_PORT_COUNT || 0);
}

async function start(
  serverUrl: string,
  { tailscale, certificate }: GatewayRoute,
  authKey?: string,
): Promise<string> {
  const node = nodeOf(tailscale);
  const port = await startNativeGateway({
    tailnet: tailscale !== null,
    upstream: serverUrl,
    node: tailscale?.node,
    hostname: HOSTNAME,
    controlURL: tailscale?.controlURL,
    authKey,
    port: portFor(node ?? activeAccountId()),
    certificate: certificate?.id,
  });
  if (tailscale) lastControlURL = tailscale.controlURL;
  setRunningGateway({
    serverUrl,
    node,
    certificate: certificate?.id ?? null,
    port,
  });
  const gateway = loopbackUrl(port);
  setStatus(await getTailscaleStatus());
  return gateway;
}

/**
 * Closes the gateway, and leaves the tailnet until the next start. The node
 * stays registered.
 */
export function stopGateway(): Promise<void> {
  return serially(stopRunning);
}

async function stopRunning(): Promise<void> {
  if (!runningGateway) return;
  setRunningGateway(null);
  try {
    await stopTailscale();
  } finally {
    setStatus({ state: "Off" });
  }
}

/**
 * Removes one of this phone's nodes from the tailnet and deletes its keys,
 * running or not. Best effort: the keys go even when the tailnet can't be
 * reached. `node` names one that has no saved settings. A gateway without a
 * tailnet keeps running.
 */
export function forgetGateway(
  settings: TailscaleSettings | null,
  node: string | undefined = settings?.node,
): Promise<void> {
  return serially(async () => {
    // Forgetting logs out of whichever node runs, so another one stops first.
    if (
      runningGateway?.node &&
      runningGateway.node !== (node ?? FIRST_ACCOUNT_ID)
    ) {
      await stopRunning().catch(() => {});
    }
    if (runningGateway?.node) setRunningGateway(null);
    try {
      await forgetTailscale(settings?.controlURL ?? lastControlURL, node);
    } catch {
      // Nothing left to do: the keys are gone either way.
    } finally {
      if (!runningGateway) setStatus({ state: "Off" });
    }
  });
}

export class TailscaleConnectError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TailscaleConnectError";
  }
}

/**
 * Opens Tailscale's sign-in page, asking Tailscale for one first when the node
 * has none, as after its key expired.
 */
export async function openTailscaleSignIn(): Promise<void> {
  const url = status.loginURL ?? (await askForSignInPage());
  await openSignInPage(url);
}

function askForSignInPage(): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    let done = false;
    const finish = (url: string | undefined, error?: unknown) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      unsubscribe();
      if (url) resolve(url);
      else reject(error);
    };
    const unsubscribe = subscribeToTailscaleStatus(() => {
      if (status.loginURL) finish(status.loginURL);
    });
    const timer = setTimeout(
      () =>
        finish(
          undefined,
          new TailscaleConnectError(
            "Tailscale didn't send a sign-in page. Check your connection and try again.",
          ),
        ),
      SIGN_IN_PAGE_TIMEOUT_MS,
    );
    signInTailscale().catch((error: unknown) => finish(undefined, error));
  });
}

/**
 * Replaces this phone's node with one an auth key signs in, as when the old
 * node's key expired. tsnet only reads an auth key for a node it hasn't
 * created yet, so the old node's keys go first. Aurral's sign-in stays.
 */
export async function rejoinTailnet(
  serverUrl: string,
  route: GatewayRoute & { tailscale: TailscaleSettings },
  authKey: string,
): Promise<void> {
  const session = currentSession();
  // Another account opened meanwhile has the API client, and may have a node
  // of its own running.
  const stillOpen = () => {
    if (currentSession() !== session) {
      throw new TailscaleConnectError("Joining the tailnet was cancelled.");
    }
  };
  await forgetGateway(route.tailscale);
  stillOpen();
  const gateway = await startGateway(serverUrl, route, authKey);
  stillOpen();
  setBaseUrl(gateway);
  await waitForTailnet({ usingAuthKey: true });
}

type WaitOptions = {
  signal?: AbortSignal;
  /** Waits for the key to sign the node in before offering the sign-in page. */
  usingAuthKey?: boolean;
  timeoutMs?: number;
};

/**
 * Resolves once the node is on the tailnet. When it needs signing in, opens
 * Tailscale's sign-in page, and fails if that page closes without it.
 */
export function waitForTailnet({
  signal,
  usingAuthKey = false,
  timeoutMs = CONNECT_TIMEOUT_MS,
}: WaitOptions = {}): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const cleanups: (() => void)[] = [];
    let signInOpened = false;
    let signInAllowed = !usingAuthKey;
    let done = false;

    const finish = (error?: Error) => {
      if (done) return;
      done = true;
      timers.forEach(clearTimeout);
      cleanups.forEach((cleanup) => cleanup());
      unsubscribe();
      signal?.removeEventListener("abort", onAbort);
      if (error) reject(error);
      else resolve();
    };
    // Signing in brings the node up within moments of the page closing.
    const settleAfterSignIn = () =>
      timers.push(
        setTimeout(
          () =>
            finish(
              new TailscaleConnectError("Tailscale sign-in wasn't finished."),
            ),
          SIGN_IN_SETTLE_MS,
        ),
      );
    const onAbort = () =>
      finish(new TailscaleConnectError("Joining the tailnet was cancelled."));

    const check = () => {
      const current = status;
      if (current.state === "Running") {
        finish();
        return;
      }
      if (current.state === "NeedsMachineAuth") {
        finish(
          new TailscaleConnectError(
            "An admin has to approve this phone in the Tailscale admin console. Try again once it's approved.",
          ),
        );
        return;
      }
      if (current.state === "Stopped" || current.state === "Off") {
        finish(
          new TailscaleConnectError(
            current.error
              ? `Tailscale stopped: ${current.error}`
              : "Tailscale stopped before joining the tailnet.",
          ),
        );
        return;
      }
      if (current.state !== "NeedsLogin" || !current.loginURL) return;
      // Once: the URL can change while the page is open.
      if (!signInAllowed || signInOpened) return;
      signInOpened = true;
      openSignInPage(current.loginURL).then(
        (result) => {
          if (result.type !== "opened") {
            settleAfterSignIn();
            return;
          }
          // Android answers as soon as the Custom Tab opens. It has closed
          // once the app is back in front.
          let leftApp = false;
          const subscription = AppState.addEventListener("change", (next) => {
            if (next !== "active") {
              leftApp = true;
              return;
            }
            if (!leftApp) return;
            subscription.remove();
            settleAfterSignIn();
          });
          cleanups.push(() => subscription.remove());
        },
        () =>
          finish(
            new TailscaleConnectError(
              "Unable to open Tailscale's sign-in page.",
            ),
          ),
      );
    };

    const unsubscribe = subscribeToTailscaleStatus(check);
    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener("abort", onAbort, { once: true });
    timers.push(
      setTimeout(
        () =>
          finish(
            new TailscaleConnectError(
              "Timed out joining the tailnet. Check your connection and try again.",
            ),
          ),
        timeoutMs,
      ),
    );
    if (usingAuthKey) {
      timers.push(
        setTimeout(() => {
          if (status.state === "NeedsLogin") {
            finish(
              new TailscaleConnectError(
                status.error
                  ? `Tailscale didn't accept the auth key: ${status.error}`
                  : "Tailscale didn't accept the auth key.",
              ),
            );
          } else {
            signInAllowed = true;
            check();
          }
        }, AUTH_KEY_GRACE_MS),
      );
    }
    check();
  });
}

function dismissSignIn() {
  signInPageOpen = false;
  if (IS_ANDROID) {
    void closeBrowserTab().catch(() => {});
    return;
  }
  try {
    void Promise.resolve(WebBrowser.dismissBrowser()).catch(() => {});
  } catch {
    // No page open.
  }
}

/**
 * Opens Tailscale's sign-in page the first time the node restored at launch
 * needs one, as after it was removed from the tailnet or its key expired.
 * Waits while the app is in the background, so the page never opens under
 * CarPlay or Android Auto. Returns a function to stop.
 */
export function signInWhenAsked(): () => void {
  let watching = true;
  let asked = false;
  const check = () => {
    if (!watching) return;
    // That node is gone. A later one, as an auth key joins, isn't this
    // watcher's to sign in.
    if (status.state === "Off") {
      stop();
      return;
    }
    if (status.state !== "NeedsLogin") return;
    if (AppState.currentState === "background") return;
    if (!status.loginURL) {
      // tsnet only asks for a page when it starts, so a key that expires
      // later leaves none.
      if (!asked) {
        asked = true;
        void signInTailscale().catch(() => {});
      }
      return;
    }
    // Once a launch. Settings › Server can open it again.
    stop();
    void openSignInPage(status.loginURL).catch(() => {});
  };
  const unsubscribe = subscribeToTailscaleStatus(check);
  const appState = AppState.addEventListener("change", check);
  const stop = () => {
    watching = false;
    unsubscribe();
    appState.remove();
  };
  check();
  return stop;
}

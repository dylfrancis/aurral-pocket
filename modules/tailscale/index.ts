import { Platform } from "react-native";
import {
  requireOptionalNativeModule,
  type EventSubscription,
} from "expo-modules-core";

/** "Off", or the Tailscale backend's own state. */
export type TailscaleState =
  | "Off"
  | "NoState"
  | "NeedsLogin"
  | "NeedsMachineAuth"
  | "Starting"
  | "Running"
  | "Stopped";

export type TailscaleStatus = {
  state: TailscaleState;
  /** Set while the node waits for someone to approve it in the browser. */
  loginURL?: string;
  port?: number;
  tailnetIPs?: string[];
  dnsName?: string;
  error?: string;
};

export type GatewayStartOptions = {
  /**
   * Through the app's own Tailscale node. Without it, straight over the
   * network, for a client certificate, and the Tailscale options go unread.
   */
  tailnet: boolean;
  /** The server's URL: its tailnet URL through Tailscale. */
  upstream: string;
  /** Whose keys to use, each in a folder of its own. Left out, the first's. */
  node?: string;
  hostname?: string;
  /** A Headscale server, or Tailscale's when left out. */
  controlURL?: string;
  /** Only read the first time. Left out, the node signs in in the browser. */
  authKey?: string;
  /** The loopback port to try first. */
  port?: number;
  verbose?: boolean;
  /** The id of a client certificate to show the server (mTLS). */
  certificate?: string;
};

export type RelayOptions = {
  /** The Cast device's IP address. The relay listens on the phone's toward it. */
  peer: string;
  /** The server as the app reaches it: its own origin, or the gateway's. */
  origin: string;
  headers: Record<string, string>;
  /** The port to try first. */
  port: number;
};

type TailscaleNativeModule = {
  /** False in a build without the gateway library. */
  isAvailable: boolean;
  /** Android only, in a build with the gateway library. */
  canRelay?: boolean;
  startRelay?(options: RelayOptions): Promise<string>;
  relayUrls?(urls: string[]): Promise<string[]>;
  stopRelay?(): Promise<void>;
  start(options: GatewayStartOptions): Promise<number>;
  stop(): Promise<void>;
  forget(controlURL: string | null, node: string | null): Promise<void>;
  signIn(): Promise<void>;
  /** Android only. */
  closeBrowserTab?(): Promise<void>;
  getStatus(): Promise<string>;
  addListener(
    event: "onStatus",
    listener: (event: { status: string }) => void,
  ): EventSubscription;
};

/** Null on web and in Expo Go. */
const Tailscale =
  requireOptionalNativeModule<TailscaleNativeModule>("Tailscale");

export const isTailscaleAvailable = Tailscale?.isAvailable === true;

function parse(status: string): TailscaleStatus {
  return JSON.parse(status) as TailscaleStatus;
}

function required(): TailscaleNativeModule {
  if (!Tailscale || !isTailscaleAvailable) {
    throw new Error("Tailscale isn't available on this device.");
  }
  return Tailscale;
}

/**
 * Opens the loopback gateway, and joins the tailnet with `tailnet`. Resolves
 * with the port once it's open, before the node connects.
 */
export function startNativeGateway(
  options: GatewayStartOptions,
): Promise<number> {
  return required().start(options);
}

/**
 * Closes the gateway, and leaves the tailnet until the next start. The node
 * stays registered.
 */
export function stopTailscale(): Promise<void> {
  return isTailscaleAvailable && Tailscale
    ? Tailscale.stop()
    : Promise.resolve();
}

/**
 * Removes this phone's node from the tailnet and deletes its keys. A gateway
 * without a tailnet keeps running.
 */
export function forgetTailscale(
  controlURL?: string,
  node?: string,
): Promise<void> {
  return isTailscaleAvailable && Tailscale
    ? Tailscale.forget(controlURL ?? null, node ?? null)
    : Promise.resolve();
}

/**
 * Asks Tailscale for a sign-in page, which arrives as the status's loginURL.
 * Does nothing unless the node needs signing in.
 */
export function signInTailscale(): Promise<void> {
  return isTailscaleAvailable && Tailscale
    ? Tailscale.signIn()
    : Promise.resolve();
}

/**
 * Closes a page `expo-web-browser` opened on Android by removing the task its
 * Custom Tab runs in, since Android has no call to close the tab itself. Does
 * nothing elsewhere.
 */
export function closeBrowserTab(): Promise<void> {
  return Platform.OS === "android" && Tailscale?.closeBrowserTab
    ? Tailscale.closeBrowserTab()
    : Promise.resolve();
}

/** Asked of the gateway, which can take as long as a start does to answer. */
export async function getTailscaleStatus(): Promise<TailscaleStatus> {
  return isTailscaleAvailable && Tailscale
    ? parse(await Tailscale.getStatus())
    : { state: "Off" };
}

export function addTailscaleStatusListener(
  listener: (status: TailscaleStatus) => void,
): EventSubscription | null {
  if (!isTailscaleAvailable || !Tailscale) return null;
  return Tailscale.addListener("onStatus", ({ status }) =>
    listener(parse(status)),
  );
}

/** Android only: iOS suspends the app while it casts. */
export const canRelayToCast = Tailscale?.canRelay === true;

function relay(): Required<
  Pick<TailscaleNativeModule, "startRelay" | "relayUrls" | "stopRelay">
> {
  const { startRelay, relayUrls, stopRelay } = Tailscale ?? {};
  if (!canRelayToCast || !startRelay || !relayUrls || !stopRelay) {
    throw new Error("This phone can't relay to Cast devices.");
  }
  return { startRelay, relayUrls, stopRelay };
}

/**
 * Keeps the relay running for the same server, headers and address; anything
 * else replaces it. Resolves with its base URL.
 */
export function startCastRelay(options: RelayOptions): Promise<string> {
  return relay().startRelay(options);
}

/**
 * The address a Cast device fetches each of the server's `urls` from, in
 * order. The same URL gets the same address while the relay runs.
 */
export function castRelayUrls(urls: string[]): Promise<string[]> {
  return urls.length > 0 ? relay().relayUrls(urls) : Promise.resolve([]);
}

/** Closes the relay and forgets its URLs. */
export function stopCastRelay(): Promise<void> {
  return canRelayToCast ? relay().stopRelay() : Promise.resolve();
}

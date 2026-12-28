import {
  requireOptionalNativeModule,
  type EventSubscription,
} from "expo-modules-core";

import bonjourTypes from "./bonjour.json";

export type BonjourService = {
  host: string;
  port: number;
  type: string;
  path: string;
};

export type CastDevice = {
  id: string;
  name: string;
  kind: "tv" | "speaker" | "group";
  /** Connected, or on its way to it. */
  connected: boolean;
};

export type CastNetwork = {
  devices: CastDevice[];
  /** The connected device's volume, from 0 to 1. Null while there's none. */
  volume: number | null;
};

/** The device a Cast session is on: its id in `CastDevice` and its address. */
export type ConnectedCastDevice = { id: string; address: string };

type CastDevicesNativeModule = {
  /** Android only. */
  connectedDevice?(): Promise<ConnectedCastDevice | null>;
  discoverBonjour?(types: string[]): Promise<BonjourService[]>;
  stopBonjour?(): Promise<void>;
  discoverDlna?(host: string, requests: string[]): Promise<string[]>;
  discoverWifiDlna?(unused: string[]): Promise<string[]>;
  stopWifiDlna?(): Promise<void>;
  start(): Promise<void>;
  stop(): Promise<void>;
  /** iOS only. */
  stopDiscovery?(): Promise<void>;
  connect(id: string): Promise<boolean>;
  setVolume(volume: number): Promise<void>;
  addListener(
    event: "onChange",
    listener: (network: CastNetwork) => void,
  ): EventSubscription;
};

/** Null on web and in Expo Go. */
const CastDevicesModule =
  requireOptionalNativeModule<CastDevicesNativeModule>("CastDevices");

/**
 * Report the devices around, now and as they change, until stopped. Rejects
 * when Cast can't be watched: not started yet on iOS, or no Google Play
 * services on Android.
 */
export async function startCastWatch(): Promise<void> {
  await CastDevicesModule?.start();
}

export async function stopCastWatch(): Promise<void> {
  await CastDevicesModule?.stop();
}

/**
 * Stop the Cast SDK's own search, until the next watch. Android's only stops
 * with the app.
 */
export async function stopCastDiscovery(): Promise<void> {
  await CastDevicesModule?.stopDiscovery?.();
}

export function addCastListener(
  listener: (network: CastNetwork) => void,
): EventSubscription | null {
  return CastDevicesModule?.addListener("onChange", listener) ?? null;
}

/** Leaves a device already connected. False when it can't connect. */
export async function connectCastDevice(id: string): Promise<boolean> {
  return (await CastDevicesModule?.connect(id)) ?? false;
}

export async function setCastVolume(volume: number): Promise<void> {
  await CastDevicesModule?.setVolume(volume);
}

/** Null with no session, and always on iOS. */
export async function connectedCastDevice(): Promise<ConnectedCastDevice | null> {
  return (await CastDevicesModule?.connectedDevice?.()) ?? null;
}

export const canSearchDlna = !!CastDevicesModule?.discoverDlna;

export async function discoverBonjour(): Promise<BonjourService[]> {
  return (await CastDevicesModule?.discoverBonjour?.(bonjourTypes)) ?? [];
}

export function stopBonjour() {
  void CastDevicesModule?.stopBonjour?.().catch(() => {});
}

export async function discoverDlna(
  host = "239.255.255.250",
): Promise<string[]> {
  // Some devices respond only to a service search, or miss the first packet.
  const requests = ["device:MediaRenderer:1", "service:AVTransport:1"].map(
    (target) =>
      [
        "M-SEARCH * HTTP/1.1",
        `HOST: ${host}:1900`,
        'MAN: "ssdp:discover"',
        "MX: 1",
        `ST: urn:schemas-upnp-org:${target}`,
        "",
        "",
      ].join("\r\n"),
  );
  return (await CastDevicesModule?.discoverDlna?.(host, requests)) ?? [];
}

export const canSearchWifiDlna = !!CastDevicesModule?.discoverWifiDlna;

export async function discoverWifiDlna(): Promise<string[]> {
  // Keep the native argument compatible with existing development builds.
  return (await CastDevicesModule?.discoverWifiDlna?.([])) ?? [];
}

export function stopWifiDlna() {
  void CastDevicesModule?.stopWifiDlna?.().catch(() => {});
}

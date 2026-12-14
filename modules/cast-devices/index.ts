import {
  requireOptionalNativeModule,
  type EventSubscription,
} from "expo-modules-core";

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

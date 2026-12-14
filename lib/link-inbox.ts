import { useSyncExternalStore } from "react";
import {
  clearSharedPayloads,
  getSharedPayloads,
  type SharePayload,
} from "expo-sharing";
import { createListeners } from "@/lib/listeners";
import { linkFromSharePayloads } from "@/lib/streaming-links";

/**
 * A link handed to Pocket from another app. `url` is null when a share held
 * no link, or couldn't be read (`unreadable`). `id` tells two arrivals of the
 * same link apart.
 */
export type IncomingLink = {
  id: number;
  url: string | null;
  unreadable?: boolean;
};

/** Arrived, and not shown yet: no one is signed in, or the sheet waits. */
let waiting: IncomingLink | null = null;
/** The link the sheet is opening. */
let shown: IncomingLink | null = null;
let lastId = 0;
const listeners = createListeners();

/**
 * Holds a link until the link sheet can show it. It lasts for this run of the
 * app only, and a newer link replaces it.
 *
 * The same link while it's still waiting or open is one arrival seen twice:
 * on Android, a link that brings back a closed app comes both as the link
 * that opened it and as a new link.
 */
export function receiveLink(
  url: string | null,
  { unreadable = false } = {},
): void {
  if (url && (url === waiting?.url || url === shown?.url)) return;
  lastId += 1;
  waiting = { id: lastId, url, ...(unreadable && { unreadable }) };
  listeners.emit();
}

/**
 * Reads what was shared to Pocket. expo-sharing keeps the share until it's
 * cleared, so it's cleared at once and the next share can't read as this one.
 *
 * Nothing waiting means the share was read already: the link that opened
 * Pocket for it comes back each time the app's screens start again in the
 * same run, as after a reload, a rebuilt Android activity or iOS reconnecting
 * the window.
 */
export function receiveShare(): void {
  let payloads: SharePayload[];
  try {
    payloads = getSharedPayloads();
  } catch (error) {
    console.error(error);
    clearShare();
    receiveLink(null, { unreadable: true });
    return;
  }
  if (payloads.length === 0) return;
  clearShare();
  receiveLink(linkFromSharePayloads(payloads));
}

function clearShare(): void {
  try {
    clearSharedPayloads();
  } catch (error) {
    console.error(error);
  }
}

/** The sheet shows the waiting link, unless a newer one has come in since. */
export function showLink(id: number): void {
  if (waiting?.id !== id) return;
  shown = waiting;
  waiting = null;
  listeners.emit();
}

export function closeLink(id: number): void {
  if (shown?.id !== id) return;
  shown = null;
  listeners.emit();
}

const readWaiting = () => waiting;
const readShown = () => shown;

export function useWaitingLink(): IncomingLink | null {
  return useSyncExternalStore(listeners.add, readWaiting, readWaiting);
}

export function useShownLink(): IncomingLink | null {
  return useSyncExternalStore(listeners.add, readShown, readShown);
}

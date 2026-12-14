import { useSyncExternalStore } from "react";
import { clearSharedPayloads, getSharedPayloads } from "expo-sharing";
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
 */
export function receiveLink(
  url: string | null,
  { unreadable = false } = {},
): void {
  lastId += 1;
  waiting = { id: lastId, url, ...(unreadable && { unreadable }) };
  listeners.emit();
}

/**
 * Reads what was shared to Pocket. expo-sharing keeps the share until it's
 * cleared, so it's cleared at once and the next share can't read as this one.
 */
export function receiveShare(): void {
  let url: string | null = null;
  let unreadable = false;
  try {
    url = linkFromSharePayloads(getSharedPayloads());
  } catch (error) {
    console.error(error);
    unreadable = true;
  } finally {
    try {
      clearSharedPayloads();
    } catch (error) {
      console.error(error);
    }
  }
  receiveLink(url, { unreadable });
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

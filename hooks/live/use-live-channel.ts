import { useEffect, useEffectEvent, useSyncExternalStore } from "react";
import { useIsForeground } from "@/hooks/use-is-foreground";
import {
  isLiveSocketConnected,
  subscribeToLiveChannel,
  subscribeToLiveStatus,
} from "@/lib/api/live-socket";
import type {
  LiveChannel,
  LiveMessage,
  LiveMessageType,
} from "@/lib/types/live";

/**
 * Hears a channel's messages of the given types while mounted and the app is
 * in the foreground. Messages sent while not listening are lost, so refetch
 * when `isConnected` turns true.
 */
export function useLiveChannel<
  C extends LiveChannel,
  T extends LiveMessageType<C>,
>(
  channel: C,
  types: readonly T[],
  onMessage: (message: LiveMessage<C, T>) => void,
  { enabled = true }: { enabled?: boolean } = {},
): { isConnected: boolean } {
  const isConnected = useSyncExternalStore(
    subscribeToLiveStatus,
    isLiveSocketConnected,
    isLiveSocketConnected,
  );
  // The socket stays up behind a phone that plays, or was just paused, in the
  // background.
  const foreground = useIsForeground();
  const listening = enabled && foreground;
  const hear = useEffectEvent(onMessage);
  // Callers pass the types inline, so a new array each render.
  const typesKey = types.join("\n");

  useEffect(() => {
    if (!listening) return;
    return subscribeToLiveChannel(
      channel,
      typesKey.split("\n") as T[],
      (message) => hear(message),
    );
  }, [channel, typesKey, listening]);

  return { isConnected: listening && isConnected };
}

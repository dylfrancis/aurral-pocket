import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/contexts/auth-context";
import { useIsForeground } from "@/hooks/use-is-foreground";
import { usePlaybackStateHere, type PlaybackState } from "@/lib/player/player";
import { getMe } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/client";
import {
  onLiveSocketRefused,
  openLiveSocket,
  resumeLiveSocket,
} from "@/lib/api/live-socket";
import { useGatewayUrl } from "@/lib/tailscale";
import { holdBackgroundTime } from "@/modules/background-time";

/**
 * How long the phone stays one of the account's players after a pause, so a
 * player that paused it from afar can play it again. Android keeps a paused
 * player's service in the foreground as long, which a play started from the
 * background needs.
 */
const STAY_MS = 10 * 60_000;

/**
 * Keeps one socket open for the signed-in session while the app is in the
 * foreground, and while the phone plays in the background and for a while
 * after a pause, so the account's other Aurral players can still see and
 * control it.
 */
export function useLiveSocketFollowsSession() {
  const { serverUrl, token, customHeaders } = useAuth();
  const foreground = useIsForeground();
  const state = usePlaybackStateHere();
  const justPaused = useJustPaused(state, foreground);
  const open =
    foreground || state === "playing" || state === "buffering" || justPaused;
  // Set when the app reaches the server through its own Tailscale node, and
  // follows the gateway to a new port.
  const gateway = useGatewayUrl(serverUrl);

  useEffect(() => {
    if (!serverUrl || !token || !open) return;
    return openLiveSocket({
      serverUrl: gateway ?? serverUrl,
      token,
      customHeaders,
    });
  }, [serverUrl, gateway, token, customHeaders, open]);

  // A refused socket means the session may be gone. Asking the server starts
  // the usual re-auth when it is, and its new token reopens the socket. Any
  // other answer, or none, leaves the socket to try again.
  useEffect(
    () =>
      onLiveSocketRefused(() => {
        getMe()
          .then(() => resumeLiveSocket())
          .catch((error) => {
            if (!(error instanceof ApiError && error.status === 401)) {
              resumeLiveSocket();
            }
          });
      }),
    [],
  );
}

/**
 * True for STAY_MS after the phone pauses, while it stays paused. In the
 * background on iOS, only until iOS is about to suspend the app, so the socket
 * closes cleanly first and a command never waits in a suspended app to play
 * much later. The background-time module keeps the count in the background,
 * where Android stops JS timers.
 */
function useJustPaused(state: PlaybackState, foreground: boolean): boolean {
  const [wasState, setWasState] = useState(state);
  const [paused, setPaused] = useState(false);
  // Cleared once the app is back, where iOS may give more time and Android's
  // JS timers run again, and when the phone plays or stops.
  const [outOfTime, setOutOfTime] = useState(false);
  if (state !== wasState) {
    setWasState(state);
    setPaused(
      state === "paused" &&
        (wasState === "playing" || wasState === "buffering"),
    );
    setOutOfTime(false);
  }
  if (foreground && outOfTime) setOutOfTime(false);

  // For a hold that starts after the pause.
  const stayEnds = useRef(0);
  useEffect(() => {
    if (!paused) return;
    stayEnds.current = Date.now() + STAY_MS;
    const timer = setTimeout(() => setPaused(false), STAY_MS);
    return () => clearTimeout(timer);
  }, [paused]);

  const holding = paused && !foreground && !outOfTime;
  useEffect(() => {
    if (!holding) return;
    return holdBackgroundTime(stayEnds.current - Date.now(), () =>
      setOutOfTime(true),
    );
  }, [holding]);

  return paused && !outOfTime;
}

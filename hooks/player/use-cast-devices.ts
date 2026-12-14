import { useEffect, useState } from "react";
import { usePlaybackSettings } from "@/lib/player/playback-settings";
import { castAvailable, lookForCastDevices } from "@/lib/player/player";
import {
  addCastListener,
  startCastWatch,
  stopCastWatch,
  type CastNetwork,
} from "@/modules/cast-devices";

const NONE: CastNetwork = { devices: [], volume: null };

/** The first devices take about six seconds to answer. */
const SEARCH_MS = 10_000;

export type CastSearch = CastNetwork & {
  /**
   * "unavailable" for a server that Cast devices can't reach, through
   * Tailscale or a client certificate, on a phone that can't relay to them
   * (an iPhone). "searching" while nothing's found and it's too soon to say
   * there's nothing. "failed" when Cast couldn't be started or watched, so no
   * device will ever show.
   */
  status: "unavailable" | "off" | "searching" | "searched" | "failed";
};

export function useCastDevices(): CastSearch {
  const { googleCast } = usePlaybackSettings();
  const [available] = useState(castAvailable);
  const [network, setNetwork] = useState(NONE);
  const [isEarly, setIsEarly] = useState(true);
  const [failed, setFailed] = useState(false);
  const looks = googleCast && available;

  useEffect(() => {
    if (!looks) return;
    let live = true;
    const subscription = addCastListener(setNetwork);
    const timer = setTimeout(() => setIsEarly(false), SEARCH_MS);
    lookForCastDevices()
      .then(() => (live ? startCastWatch() : undefined))
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
      clearTimeout(timer);
      subscription?.remove();
      stopCastWatch().catch(() => {});
      setNetwork(NONE);
      setIsEarly(true);
      setFailed(false);
    };
  }, [looks]);

  if (!available) return { ...NONE, status: "unavailable" };
  if (!googleCast) return { ...NONE, status: "off" };
  if (failed) return { ...network, status: "failed" };
  const searching = isEarly && network.devices.length === 0;
  return { ...network, status: searching ? "searching" : "searched" };
}

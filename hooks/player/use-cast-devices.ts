import { useEffect, useState } from "react";
import { castCanReachServer } from "@/lib/player/cast";
import { lookForCastDevices } from "@/lib/player/player";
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
  /** Nothing found yet, and it's too soon to say there's nothing. */
  searching: boolean;
};

/** None for a server that Cast devices can't reach. */
export function useCastDevices(): CastSearch {
  const [network, setNetwork] = useState(NONE);
  const [isEarly, setIsEarly] = useState(castCanReachServer);

  useEffect(() => {
    if (!castCanReachServer()) return;
    let live = true;
    const subscription = addCastListener(setNetwork);
    const timer = setTimeout(() => setIsEarly(false), SEARCH_MS);
    lookForCastDevices()
      .then(() => (live ? startCastWatch() : undefined))
      .catch(() => {});
    return () => {
      live = false;
      clearTimeout(timer);
      subscription?.remove();
      stopCastWatch().catch(() => {});
    };
  }, []);

  return { ...network, searching: isEarly && network.devices.length === 0 };
}

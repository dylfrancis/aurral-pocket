import { useCallback } from "react";
import { notifyError } from "@/lib/feedback";
import { startRadio } from "@/lib/player/player";
import type { RadioStation } from "@/lib/player/radio";
import type { PlayerTrack } from "@/lib/player/track-item";

/**
 * Start a station, saying so when it can't. Android shows a toast's title
 * alone, so each title carries the reason.
 */
export function useStartRadio() {
  return useCallback(
    async (station: RadioStation, first: PlayerTrack | null = null) => {
      try {
        const result = await startRadio(station, first);
        if (result === "offline") {
          notifyError("Radio needs a connection");
        } else if (result === "empty") {
          notifyError("No similar music in your Library");
        }
      } catch {
        notifyError("Couldn't start radio");
      }
    },
    [],
  );
}

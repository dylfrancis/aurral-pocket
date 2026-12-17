import { useEffect } from "react";
import * as Burnt from "burnt";
import { onMissingFile } from "@/lib/player/player";

/**
 * Says why the player skipped a song offline, or stopped on it: its saved or
 * fetched file went missing, as when the phone clears space. Android shows
 * only the title, so the title says it all. No haptic: the player got there
 * on its own, often with the phone in a pocket.
 */
export function useMissingFileToast() {
  useEffect(
    () =>
      onMissingFile(({ track, paused }) => {
        Burnt.toast({
          title: paused
            ? `Paused: couldn't find ${track.title} on this phone`
            : `Couldn't find ${track.title} on this phone`,
          preset: "error",
        });
      }),
    [],
  );
}

import { useEffect } from "react";
import * as Burnt from "burnt";
import { onConversionFailed } from "@/lib/player/player";

/**
 * Says why the player skipped a song, or stopped on it: Aurral couldn't
 * convert it to the profile's format, and the original would ignore the
 * profile. Android shows only the title, so the title says it all. No haptic:
 * the player got there on its own, often with the phone in a pocket.
 */
export function useConversionFailureToast() {
  useEffect(
    () =>
      onConversionFailed(({ track, paused }) => {
        Burnt.toast({
          title: paused
            ? `Paused: couldn't transcode ${track.title}`
            : `Couldn't transcode ${track.title}`,
          preset: "error",
        });
      }),
    [],
  );
}

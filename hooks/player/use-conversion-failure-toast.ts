import { useEffect } from "react";
import * as Burnt from "burnt";
import { onConversionFailed } from "@/lib/player/player";

/**
 * Says why the player skipped a song: Aurral couldn't convert it to the
 * profile's format, and the original would ignore the profile. Android shows
 * only the title, so the title says it all.
 */
export function useConversionFailureToast() {
  useEffect(
    () =>
      onConversionFailed((track) => {
        Burnt.toast({
          title: `Couldn't transcode ${track.title}`,
          preset: "error",
        });
      }),
    [],
  );
}

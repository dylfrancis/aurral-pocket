import { useEffect } from "react";
import * as Burnt from "burnt";
import { onPreviewMissing } from "@/lib/player/player";
import { knownPreviewSource } from "@/lib/player/preview-sources";

/**
 * Says why the player skipped a preview or paused on it. Android shows only the
 * title, so it carries the reason. No haptic: the listener didn't tap anything.
 */
export function usePreviewMissingToast() {
  useEffect(
    () =>
      onPreviewMissing(({ track, paused }) => {
        const reason =
          knownPreviewSource(track) === "none"
            ? `no preview for ${track.title}`
            : `couldn't play ${track.title}`;
        Burnt.toast({
          title: paused ? `Paused: ${reason}` : capitalized(reason),
          preset: "error",
        });
      }),
    [],
  );
}

function capitalized(text: string): string {
  return text[0].toUpperCase() + text.slice(1);
}

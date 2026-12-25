import * as Burnt from "burnt";
import {
  knownPreviewSource,
  useHasNoPreview,
} from "@/lib/player/preview-sources";
import { secondsOf } from "@/lib/player/track-item";

/** A row's song that plays as a preview, as its queue item names it. */
export type PreviewedRow = {
  artist: string;
  title: string;
  durationMs?: number | null;
};

/**
 * Whether Aurral found nothing to play for a row's song, and `orExplain`, which
 * says so in place of playing. Pass null for a song in the Library.
 */
export function useNoPreview(song: PreviewedRow | null) {
  const previewed = song && {
    artist: song.artist,
    title: song.title,
    duration: secondsOf(song.durationMs),
  };
  const noPreview = useHasNoPreview(previewed);

  function orExplain(play: () => void): void {
    // This answer expires, unlike `noPreview`, so a later tap asks Aurral again.
    if (previewed && knownPreviewSource(previewed) === "none") {
      Burnt.toast({ title: "No preview for this song", preset: "none" });
      return;
    }
    play();
  }

  return { noPreview, orExplain };
}

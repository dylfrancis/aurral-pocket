import {
  previewPlayerTrack,
  queueTrackToPlayerTrack,
  type PlayerTrack,
} from "@/lib/player/track-item";
import type { LibraryQueueTrack, PreviewTrack } from "@/lib/types/library";

export type TopTrack = {
  preview: PreviewTrack;
  library: LibraryQueueTrack | null;
};

/** Case, accents and punctuation never tell two titles apart. */
function normalize(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

// "(Remastered 2009)", "[Live]" and " - 2011 Remaster" name a version of the
// same song.
const VERSION_SUFFIX =
  /\s+-\s+.*\b(remaster(ed)?|version|edit|mix|mono|stereo|live|single)\b.*$/i;

function loose(text: string): string {
  return normalize(
    text.replace(/\s*[([][^)\]]*[)\]]/g, " ").replace(VERSION_SUFFIX, ""),
  );
}

/**
 * Matches by recording MBID, else by title: exact, then without a version
 * note. On a tie the same album wins, else the earliest one.
 */
export function matchTopTracks(
  previews: readonly PreviewTrack[],
  library: readonly LibraryQueueTrack[],
): TopTrack[] {
  const byRecording = groupBy(library, (track) => track.trackMbid ?? "");
  const exact = groupBy(library, (track) => normalize(track.title));
  const byLoose = groupBy(library, (track) => loose(track.title));

  return previews.map((preview) => {
    const candidates =
      (preview.trackMbid && byRecording.get(preview.trackMbid)) ||
      exact.get(normalize(preview.title)) ||
      byLoose.get(loose(preview.title)) ||
      [];
    const album = preview.album ? normalize(preview.album) : null;
    const match =
      (preview.albumMbid &&
        candidates.find((track) => track.albumMbid === preview.albumMbid)) ||
      (album && candidates.find((track) => normalize(track.album) === album)) ||
      candidates[0] ||
      null;
    return { preview, library: match };
  });
}

function groupBy<T>(items: readonly T[], keyOf: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    if (!key) continue;
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

/** A preview's queue id, kept apart from the Library's numeric track ids. */
export function topTrackPreviewId(preview: PreviewTrack): string {
  return `preview:${preview.id}`;
}

/** Null when the track's URL can't be built, as once the session has ended. */
export function topTrackItem(
  topTrack: TopTrack,
  artist: { name: string; mbid: string },
): PlayerTrack | null {
  if (topTrack.library) {
    return queueTrackToPlayerTrack(topTrack.library, null);
  }
  const { preview } = topTrack;
  return previewPlayerTrack({
    id: topTrackPreviewId(preview),
    title: preview.title,
    artist: artist.name,
    album: preview.album ?? "",
    artwork: preview.artworkUrl ?? null,
    durationMs: preview.duration_ms,
    clipPath: preview.preview_url,
    trackMbid: preview.trackMbid,
    artistMbid: artist.mbid,
    albumMbid: preview.albumMbid,
  });
}

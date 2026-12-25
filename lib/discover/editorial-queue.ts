import type { QueuePage } from "@/lib/player/queue-page";
import {
  previewPlayerTrack,
  queueTrackToPlayerTrack,
  type PlayerAlbumContext,
  type PlayerTrack,
} from "@/lib/player/track-item";
import type { EditorialPlaylist, EditorialTrack } from "@/lib/types/search";

/** A row of a chart or of a playlist from Discover. */
export type EditorialTrackItem<Track extends EditorialTrack = EditorialTrack> =
  { id: string; track: Track };

export function editorialRows(
  playlist: Pick<EditorialPlaylist, "provider" | "id" | "tracks">,
): EditorialTrackItem[] {
  return playlist.tracks.map((track, index) => ({
    id: `${playlist.provider}-${playlist.id}-${index}`,
    track,
  }));
}

/**
 * The id the player knows a row's sound by. A track the Library has plays as
 * that Library track, so another screen playing it lights this row too.
 */
export function editorialPlayerId({ id, track }: EditorialTrackItem): string {
  return track.owned?.id ?? id;
}

/**
 * What a row plays and queues: the Library's song when it has one, or else
 * the song's preview. Null while signed out.
 */
export function editorialRowItem({
  id,
  track,
}: EditorialTrackItem): PlayerTrack | null {
  if (track.owned) {
    return queueTrackToPlayerTrack(track.owned, track.artworkUrl);
  }
  return previewPlayerTrack({
    id,
    title: track.trackName,
    artist: track.artistName,
    album: track.albumName ?? "",
    artwork: track.artworkUrl,
    durationMs: track.durationMs,
    clipPath: track.preview_url,
    trackMbid: track.trackMbid,
    artistMbid: track.artistMbid,
    albumMbid: track.albumMbid,
  });
}

export function editorialQueue(
  rows: readonly EditorialTrackItem[],
): PlayerTrack[] {
  return rows.flatMap((row) => editorialRowItem(row) ?? []);
}

export function editorialContext({
  provider,
  id,
  name,
}: Pick<EditorialPlaylist, "provider" | "id" | "name">): PlayerAlbumContext {
  return rowsContext(name, {
    pathname: "/editorial/[provider]/[id]",
    params: { provider, id, name },
  });
}

/** `chart` is "songs", or a genre's id. */
export function chartContext(chart: string, title: string): PlayerAlbumContext {
  return rowsContext(title, {
    pathname: "/trending/[chart]",
    params: { chart },
  });
}

/** Rows as a queue named `title`, whose heading opens `page`. */
export function rowsContext(
  title: string,
  page: QueuePage,
): PlayerAlbumContext {
  return {
    albumTitle: title,
    artistName: "",
    coverPath: null,
    artworkUrl: null,
    albumMbid: null,
    artistMbid: null,
    page,
  };
}

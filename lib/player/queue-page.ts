import { isValidMbid } from "@/lib/blocklist";
import { isRecord } from "@/lib/is-record";
import type { ConnectQueueSource } from "@/lib/types/player-connect";
import type { PlayerTrack } from "@/lib/player/track-item";
import type { RadioStation } from "@/lib/player/radio";

/** The pages a queue can start from, as bare paths. "/" is the Library's home. */
export const QUEUE_PAGES = [
  "/",
  "/album/[ref]",
  "/artist/[mbid]",
  "/artist/favorites",
  "/artist/songs",
  "/artist/top-tracks",
  "/editorial/[provider]/[id]",
  "/favorite-albums",
  "/favorites",
  "/flow/[id]",
  "/genre/[genre]",
  "/offline",
  "/playlist/[id]",
  "/release/[mbid]",
  "/songs",
  "/trending/[chart]",
] as const;

/** Where "Next from …" goes in the queue. */
export type QueuePage = {
  pathname: (typeof QUEUE_PAGES)[number];
  params: Record<string, string>;
};

/** A saved queue's page. Null for one this version doesn't have. */
export function parseQueuePage(raw: unknown): QueuePage | null {
  if (!isRecord(raw) || !isRecord(raw.params)) return null;
  const pathname = QUEUE_PAGES.find((page) => page === raw.pathname);
  if (!pathname) return null;
  const params: Record<string, string> = {};
  for (const [name, value] of Object.entries(raw.params)) {
    if (typeof value === "string") params[name] = value;
  }
  return { pathname, params };
}

function albumPage(id: string, title: string): QueuePage {
  return isValidMbid(id)
    ? { pathname: "/release/[mbid]", params: { mbid: id, title } }
    : { pathname: "/album/[ref]", params: { ref: id, title } };
}

/** `ref` is the artist's MBID, or its Library id when it has none. */
export function artistPage(ref: string, name: string): QueuePage {
  return { pathname: "/artist/[mbid]", params: { mbid: ref, name } };
}

/**
 * The album or artist a station plays on from, or the album of the song it
 * started with. Null for one with no single page, such as Your Radio.
 */
export function stationPage(
  { seed, label }: RadioStation,
  first: PlayerTrack | null = null,
): QueuePage | null {
  const songAlbum = first?.albumRef || first?.albumMbid;
  if (first && songAlbum) return albumPage(songAlbum, first.album);
  if (seed.trackIds?.length) return null;
  const [albumId, ...otherAlbums] = seed.albumIds ?? [];
  if (albumId) return otherAlbums.length ? null : albumPage(albumId, label);
  const [artist, ...otherArtists] = seed.artists ?? [];
  const ref = artist?.mbid || artist?.id;
  if (!ref || otherArtists.length) return null;
  return artistPage(ref, artist.name || label);
}

/** Aurral's player names a Discover playlist's queue after its provider. */
const DISCOVER_PLAYLIST = /^(deezer|mix|discovery|community)-playlist$/;

/** The page of a queue another Aurral player started. */
export function sourcePage(source: ConnectQueueSource): QueuePage | null {
  const id = String(source.id);
  const label = source.label ?? "";
  const provider = DISCOVER_PLAYLIST.exec(source.type)?.[1];
  if (provider) {
    return {
      pathname: "/editorial/[provider]/[id]",
      params: { provider, id, name: label },
    };
  }
  switch (source.type) {
    case "album":
    case "release":
      return albumPage(id, label);
    case "artist-all":
    case "library-artist":
      return artistPage(id, label);
    case "playlist":
    case "playlist-recommendations":
      return { pathname: "/playlist/[id]", params: { id } };
    case "flow":
      return { pathname: "/flow/[id]", params: { id } };
    case "trending-songs":
      return { pathname: "/trending/[chart]", params: { chart: "songs" } };
    case "trending-genre":
      return { pathname: "/trending/[chart]", params: { chart: id } };
    default:
      return null;
  }
}

/**
 * What other Aurral players call a queue started from `page`, for
 * `sourcePage` to read back. Null for a page they have no name for.
 */
export function pageSource({
  pathname,
  params,
}: QueuePage): Pick<ConnectQueueSource, "type" | "id"> | null {
  switch (pathname) {
    case "/artist/[mbid]":
      return { type: "library-artist", id: params.mbid };
    case "/editorial/[provider]/[id]":
      return { type: `${params.provider}-playlist`, id: params.id };
    case "/flow/[id]":
      return { type: "flow", id: params.id };
    case "/trending/[chart]":
      return params.chart === "songs"
        ? { type: "trending-songs", id: "trending" }
        : { type: "trending-genre", id: params.chart };
    default:
      return null;
  }
}

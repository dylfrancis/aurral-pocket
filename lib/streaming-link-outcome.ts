import type { lookedUpAlbumHref } from "@/lib/library-read";
import type { StreamingLink } from "@/lib/types/search";
import type { ShazamMatch } from "@/modules/shazam";

/** A page every tab has, as a bare path the sheet puts under a tab. */
export type LinkPage =
  | ReturnType<typeof lookedUpAlbumHref>
  | { pathname: "/artist/[mbid]"; params: { mbid: string; name: string } };

/** What a link opens, once an album's page is known. */
export type LinkDestination =
  | { type: "page"; href: LinkPage }
  /** The song, shown as Shazam's match sheet shows one. */
  | { type: "song"; match: ShazamMatch }
  /** No MusicBrainz match: the names, searched as Search by Hand does. */
  | { type: "search"; query: string; filter: "albums" | "artists" };

export type LinkOutcome =
  | LinkDestination
  /** An album's page depends on whether the Library has it. */
  | { type: "album"; release: Parameters<typeof lookedUpAlbumHref>[0] };

/**
 * What a resolved link opens. `url` is the link Aurral read, which the song's
 * sheet looks up again from the cache. Aurral names an artist for every link,
 * and an album or song by its title.
 */
export function linkOutcome(link: StreamingLink, url: string): LinkOutcome {
  const artistName = link.artist.name ?? "";
  if (link.kind === "track" && link.track?.title) {
    return {
      type: "song",
      match: {
        title: link.track.title,
        artist: link.artist.name,
        album: link.album?.title ?? null,
        artworkUrl: null,
        appleMusicUrl: url,
        isrc: null,
        shazamId: null,
      },
    };
  }
  if (link.kind === "album" && link.album) {
    if (!link.album.mbid) {
      return {
        type: "search",
        query: [link.album.title, artistName].filter(Boolean).join(" "),
        filter: "albums",
      };
    }
    return {
      type: "album",
      release: {
        mbid: link.album.mbid,
        title: link.album.title,
        artistName,
        artistMbid: link.artist.mbid,
      },
    };
  }
  if (link.artist.mbid) {
    return {
      type: "page",
      href: {
        pathname: "/artist/[mbid]",
        params: { mbid: link.artist.mbid, name: artistName },
      },
    };
  }
  return { type: "search", query: artistName, filter: "artists" };
}

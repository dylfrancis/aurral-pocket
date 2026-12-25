import { useSongPages } from "@/hooks/library/use-song-pages";
import type { PageHref } from "@/lib/app-navigation";
import { useIsOffline } from "@/lib/offline/network";
import { useSavedStatus } from "@/lib/offline/saved-library";
import type { PlayerAlbumContext } from "@/lib/player/track-item";
import { songPageLinks, type SongPageLinks } from "@/lib/song-links";

const NO_LINKS: SongPageLinks = { album: null, artist: null };

/**
 * The page the queue was started from. Null when it has none, while an
 * album's lookup runs, and offline for a page with nothing to show.
 */
export function useQueuePage(
  album: PlayerAlbumContext | null,
): PageHref | null {
  const offline = useIsOffline();
  const links = queueLinks(album);
  const pages = useSongPages(links, { artist: links.artist !== null });
  const page = album?.page;
  const savedPlaylist = useSavedStatus(
    "playlist",
    page?.pathname === "/playlist/[id]" ? page.params.id : null,
  );

  if (!page) return pages.album?.href ?? null;
  switch (page.pathname) {
    case "/album/[ref]":
    case "/release/[mbid]":
      return pages.album?.href ?? null;
    case "/artist/[mbid]":
      return pages.artist?.href ?? null;
    case "/playlist/[id]":
      return offline && !savedPlaylist ? null : page;
    // The Library offers these with no connection too.
    case "/":
    case "/favorite-albums":
    case "/favorites":
    case "/offline":
    case "/songs":
      return page;
    default:
      return offline ? null : page;
  }
}

/** An album or artist opens as it does from a song's Go to Album or Artist. */
function queueLinks(album: PlayerAlbumContext | null): SongPageLinks {
  const page = album?.page;
  if (!page) return { ...NO_LINKS, album: songPageLinks(null, album).album };
  const { pathname, params } = page;
  if (pathname === "/artist/[mbid]") {
    return { ...NO_LINKS, artist: { mbid: params.mbid, name: params.name } };
  }
  if (pathname !== "/album/[ref]" && pathname !== "/release/[mbid]") {
    return NO_LINKS;
  }
  return {
    ...NO_LINKS,
    album: {
      ref: params.ref ?? null,
      mbid: params.mbid ?? null,
      title: params.title ?? "",
      artistName: "",
      artistMbid: null,
      coverUrl: null,
    },
  };
}

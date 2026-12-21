import type { SavedAlbum } from "@/lib/offline/saved-record";
import type { PlayerAlbumContext } from "@/lib/player/track-item";

/** What a saved album's tracks play as, from the route it was saved with. */
export function savedAlbumContext({
  id,
  route,
}: SavedAlbum): PlayerAlbumContext {
  return {
    albumTitle: route.title,
    artistName: route.artistName,
    coverPath: route.coverUrl || null,
    artworkUrl: null,
    albumMbid: route.albumMbid || null,
    artistMbid: route.artistMbid || null,
    albumRef: id,
  };
}

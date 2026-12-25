import type { TrackMenuAction } from "@/components/player/track-menu-types";
import type { QueuePage } from "@/lib/player/queue-page";

/** Null for an album or artist, which have menu items of their own. */
const SOURCE_ITEMS: Record<
  QueuePage["pathname"],
  Required<Pick<TrackMenuAction, "title" | "icon">> | null
> = {
  "/": { title: "Go to Library", icon: "library" },
  "/album/[ref]": null,
  "/artist/[mbid]": null,
  "/artist/favorites": { title: "Go to Favorites", icon: "favorite" },
  "/artist/songs": { title: "Go to Songs", icon: "song" },
  "/artist/top-tracks": { title: "Go to Top Tracks", icon: "popular" },
  "/editorial/[provider]/[id]": { title: "Go to Playlist", icon: "playlist" },
  "/favorite-albums": { title: "Go to Favorite Albums", icon: "favorite" },
  "/favorites": { title: "Go to Favorites", icon: "favorite" },
  "/flow/[id]": { title: "Go to Flow", icon: "flow" },
  "/genre/[genre]": { title: "Go to Genre", icon: "genre" },
  "/offline": { title: "Go to Offline", icon: "offline" },
  "/playlist/[id]": { title: "Go to Playlist", icon: "playlist" },
  "/release/[mbid]": null,
  "/songs": { title: "Go to Songs", icon: "song" },
  "/trending/[chart]": { title: "Go to Chart", icon: "trending" },
};

/** The ⋯ item that opens the page the queue was started from. */
export function sourceMenuAction(page: QueuePage): TrackMenuAction | null {
  const item = SOURCE_ITEMS[page.pathname];
  return item && { id: "source", ...item };
}

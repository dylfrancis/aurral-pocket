import type { User } from "@/lib/types/auth";
import type { SharedPlaylist } from "@/lib/types/flow";

/**
 * The server's rule: admins and the owner manage a playlist, which covers its
 * name, cover, collaborators and settings. Collaborators change only its songs.
 */
export function canManagePlaylist(
  user: Pick<User, "id" | "role"> | null | undefined,
  playlist: Pick<SharedPlaylist, "ownerUserId">,
): boolean {
  if (!user) return false;
  return user.role === "admin" || playlist.ownerUserId === user.id;
}

/** Imports Aurral can sync, by provider, as the web names them. */
const SYNC_SOURCES: Record<string, string> = {
  "spotify-playlist": "Spotify",
  "listenbrainz-playlist": "ListenBrainz",
  "listenbrainz-createdfor": "ListenBrainz",
  "lastfm-station": "Last.fm",
  "youtube-music-playlist": "YouTube Music",
  "deezer-playlist": "Deezer",
  "aurral-share": "Aurral share",
  "aurral-community": "aurral.org",
  "aurral-discovery": "Aurral",
  "aurral-mix": "Aurral",
};

/** One Aurral fills by rules. Its songs come from the Library. */
export function isSmartPlaylist(
  playlist: Pick<SharedPlaylist, "importSource">,
): boolean {
  return playlist.importSource?.provider === "smart";
}

/** The web's sync choices. 0 turns syncing off. */
export const SYNC_INTERVALS = [
  { hours: 0, label: "None" },
  { hours: 6, label: "Every 6 Hours" },
  { hours: 12, label: "Every 12 Hours" },
  { hours: 24, label: "Every 24 Hours" },
  { hours: 72, label: "Every 3 Days" },
] as const;

/** How often a playlist syncs, in hours, or 0 when it doesn't. */
export function syncHoursOf(
  playlist: Pick<SharedPlaylist, "importSource">,
): number {
  return playlist.importSource?.syncEnabled
    ? playlist.importSource.syncIntervalHours
    : 0;
}

/**
 * Who a sync comes from, or null for a playlist that can't sync: one that
 * wasn't imported, or one with collaborators.
 */
export function syncSourceOf(
  playlist: Pick<SharedPlaylist, "importSource" | "sourceName" | "members">,
): string | null {
  const provider = playlist.importSource?.provider;
  if (!provider || playlist.members?.length) return null;
  if (provider.startsWith("plugin:")) return playlist.sourceName || "a plugin";
  return SYNC_SOURCES[provider] ?? null;
}

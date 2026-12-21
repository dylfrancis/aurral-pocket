import { getCalendars } from "expo-localization";
import { api } from "./client";
import type { LibraryQueueTrack } from "@/lib/types/library";
import type {
  BridgeSongsResponse,
  CatalogPlaylistResult,
  CommunityPlaylistsResponse,
  ExploreArtistsPage,
  ExploreResponse,
  NearbyLocationChoice,
  PlaylistDirectoryGenre,
} from "@/lib/types/explore";
import type { NearbyShowsLocation } from "@/lib/types/search";

/** Explore's time-of-day row and the time-of-day mixes follow the phone's clock. */
export function deviceTimeZone(): string | undefined {
  return getCalendars()[0]?.timeZone ?? undefined;
}

/**
 * Explore's home with no category; otherwise one mood, genre, decade, scene or
 * label page. `section` returns that one row in full.
 */
export async function getExplorePage(category?: string, section?: string) {
  return api.get<ExploreResponse>("/discover/playlists/explore", {
    params: { category, section, timeZone: deviceTimeZone() },
  });
}

export async function getPlaylistDirectory() {
  return api.get<PlaylistDirectoryGenre[]>("/discover/playlists/directory");
}

export async function getCommunityPlaylists() {
  return api.get<CommunityPlaylistsResponse>("/discover/playlists/community", {
    params: { catalog: "aurral" },
  });
}

/** Aurral's own playlists, the listener's mixes and community playlists. */
export async function searchCatalogPlaylists(query: string) {
  const { playlists } = await api.get<{ playlists: CatalogPlaylistResult[] }>(
    "/search/playlists",
    { params: { q: query, catalog: "aurral" } },
  );
  return playlists;
}

/**
 * Artists related to up to 12 `seeds`. `position` counts the artists already
 * shown: Aurral's feed alternates safer and deeper picks by place.
 */
export async function getExploreArtists(seeds: string[], position: number) {
  return api.get<ExploreArtistsPage>("/discover/explore", {
    params: { seeds: seeds.join(","), position },
  });
}

/** Library songs Aurral has analyzed. An empty query suggests a few. */
export async function searchBridgeSongs(
  query: string,
): Promise<LibraryQueueTrack[]> {
  const { tracks } = await api.get<BridgeSongsResponse>("/library/bridge", {
    params: { q: query },
  });
  return tracks;
}

/**
 * `length` songs, 5 to 20, leading from one Library song to another, both
 * included. Empty when Aurral can't find that many. `avoid` favors songs other
 * than these, up to 18, for a different mix.
 */
export async function bridgeSongs(input: {
  from: number;
  to: number;
  length: number;
  avoid?: number[];
}): Promise<LibraryQueueTrack[]> {
  const { tracks } = await api.post<BridgeSongsResponse>(
    "/library/bridge",
    input,
  );
  return tracks;
}

export async function saveNearbyLocation(choice: NearbyLocationChoice) {
  return api.put<{ location: NearbyShowsLocation | null }>(
    "/discover/nearby-shows/location",
    choice,
  );
}

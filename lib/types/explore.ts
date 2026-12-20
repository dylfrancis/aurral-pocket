import type { LibraryQueueTrack } from "@/lib/types/library";
import type {
  DiscoveryArtist,
  EditorialPlaylistSummary,
} from "@/lib/types/search";

/** A mood, genre, scene or label tile. `id` names its Explore page. */
export type ExploreTopic = {
  id: string;
  name: string;
  image: string | null;
};

export type ExploreDecade = ExploreTopic & { year: number };

export type ExploreSection = {
  id: string;
  name: string;
  /** Playlists in the whole row; a rail carries at most 16. */
  total: number;
  playlists: EditorialPlaylistSummary[];
};

export type ExploreSongPick = {
  track: LibraryQueueTrack;
  title: string;
  artist: string;
  image: string | null;
};

/** A song from a genre's or decade's playlists, for its artists and albums. */
export type ExploreMusic = {
  artistId: string;
  artistName: string;
  albumId: string;
  albumTitle: string;
  cover: string | null;
  image: string | null;
};

export type ExplorePage = {
  name: string;
  genres: ExploreTopic[];
  /** A genre page's genre key. */
  genre?: string;
  /** A decade page's first year, such as 1990. */
  decade?: number;
  forYou: EditorialPlaylistSummary[];
  genreCount: number;
  decades: ExploreDecade[];
  moods: ExploreTopic[];
  scenes: ExploreTopic[];
  labels: ExploreTopic[];
  /** Without it there are no moods, scenes or labels. */
  hasEditorialCatalog: boolean;
  sections: ExploreSection[];
  songs: ExploreSongPick[];
  music: ExploreMusic[];
};

/** Null when the server has no playlist catalog, or no such page. */
export type ExploreResponse = ExplorePage | null;

export type PlaylistDirectoryGenre = {
  key: string;
  name: string;
  decades: number[];
};

export type CommunityPlaylistStyle = {
  genres: string[];
  decades: number[];
};

export type CommunityPlaylistsResponse = {
  playlists: EditorialPlaylistSummary[];
  /** Up to four ids to mix into the listener's playlist picks. */
  recommended: string[];
  styles?: Record<string, CommunityPlaylistStyle>;
};

/** One of `/search/playlists`' results. */
export type CatalogPlaylistResult = {
  source: EditorialPlaylistSummary["provider"];
  id: string;
  name: string;
  curator?: string;
  trackCount: number;
  coverUrl: string | null;
};

export type ExploreArtistsPage = {
  /** Seed ids this page used up. */
  consumed: string[];
  recommendations: DiscoveryArtist[];
};

export type BridgeSongsResponse = { tracks: LibraryQueueTrack[] };

export type NearbyLocationChoice =
  | { mode: "none" }
  | { mode: "ip" }
  | { mode: "zip"; zip: string; country?: string };

import type { ReactElement } from "react";
import { cleanup, render } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ExplorePage } from "@/lib/types/explore";
import type {
  DiscoveryArtist,
  DiscoveryResponse,
  EditorialPlaylistSummary,
} from "@/lib/types/search";

/** One of Aurral's playlists, named by its id. */
export const playlist = (
  id: string,
  extra: Partial<EditorialPlaylistSummary> = {},
): EditorialPlaylistSummary => ({
  provider: "discovery",
  id,
  name: id,
  description: null,
  trackCount: 30,
  artworkUrl: null,
  curator: "Aurral",
  ...extra,
});

export const explorePage = (extra: Partial<ExplorePage> = {}): ExplorePage => ({
  name: "Rock",
  genres: [],
  forYou: [],
  genreCount: 0,
  decades: [],
  moods: [],
  scenes: [],
  labels: [],
  hasEditorialCatalog: true,
  sections: [],
  songs: [],
  music: [],
  ...extra,
});

/** "Artist <from>" onwards, each its own id. */
export const artists = (count: number, from = 1): DiscoveryArtist[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `artist-${from + index}`,
    name: `Artist ${from + index}`,
    matchedTags: [],
    sourceArtist: null,
    sourceArtists: [],
    supportingSeeds: [],
    discoveryTier: null,
    discoveryDepth: 1,
    firstDiscoveredAt: null,
  }));

export const discovery = (
  recommendations: DiscoveryArtist[],
): DiscoveryResponse => ({
  recommendations,
  globalTop: [],
  basedOn: [],
  topTags: [],
  topGenres: [],
  lastUpdated: "run-1",
  configured: true,
});

const clients: QueryClient[] = [];

/** Renders over a query client of its own, which never retries by itself. */
export async function renderWithQueries(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false, gcTime: 0 },
    },
  });
  clients.push(client);
  await render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
  return client;
}

/**
 * For afterEach. Discover's queries keep their data for up to an hour, on a
 * timer set as they unmount, which would hold Jest open.
 */
export function clearQueries() {
  cleanup();
  clients.forEach((client) => client.clear());
  clients.length = 0;
}

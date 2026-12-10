import { api } from "./client";
import type {
  SearchArtistsResponse,
  SearchArtistsWire,
  CatalogSearchResponse,
  CatalogSearchWire,
  LibrarySearchResponse,
  StreamingLink,
  SimilarArtistsResponse,
  TagSuggestionsResponse,
  TagArtistsResponse,
  TagSearchScope,
  AddArtistRequest,
  AddArtistResponse,
  BrowseProvider,
  DiscoveryResponse,
  EditorialLibraryAddResponse,
  EditorialLinks,
  EditorialPlaylist,
  EditorialShelfResponse,
  EditorialShelfScope,
  MadeForYouResponse,
  RecentlyAddedResponse,
  RecentReleasesResponse,
  ReleaseFeedResponse,
  ReleaseWindow,
  NearbyShowsResponse,
  TrendingChartsResponse,
  TrendingGenreChart,
} from "@/lib/types/search";

/**
 * Artist search through the app contract's `GET /search`, the route album
 * search uses too.
 */
export async function searchArtists(
  query: string,
  limit = 24,
): Promise<SearchArtistsResponse> {
  const { items } = await api.get<SearchArtistsWire>("/search", {
    params: { q: query, scope: "artist", limit },
  });
  return {
    artists: items.map(({ id, name, disambiguation }) => ({
      id,
      name,
      disambiguation: disambiguation || null,
    })),
  };
}

/**
 * Up to 30 catalog artists, albums and songs for `query`, the server's most. Unlike
 * `GET /search`, which answers an empty list when the metadata server is
 * down, this route says so with `status: "unavailable"`.
 */
export async function searchCatalog(
  query: string,
  limit = 30,
): Promise<CatalogSearchResponse> {
  const { status, artists, albums, tracks } = await api.get<CatalogSearchWire>(
    "/search/unified",
    { params: { q: query, limit } },
  );
  return {
    status,
    artists: artists.map(({ id, name, disambiguation }) => ({
      id,
      name,
      disambiguation: disambiguation || null,
    })),
    albums: albums.flatMap((album) =>
      album.id
        ? [
            {
              type: "album" as const,
              id: album.id,
              title: album.title,
              artistName: album.artistName,
              artistMbid: album.artistMbid ?? null,
              releaseDate: album.releaseDate ?? null,
              primaryType: album.primaryType ?? null,
              secondaryTypes: album.secondaryTypes ?? [],
              coverUrl: album.coverUrl ?? null,
            },
          ]
        : [],
    ),
    songs: tracks.map((song) => ({
      id: song.id,
      title: song.title,
      artistName: song.artistName,
      albumTitle: song.albumTitle,
      albumMbid: song.albumMbid ?? null,
      artistMbid: song.artistMbid ?? null,
      coverUrl: song.coverUrl ?? null,
      inLibrary: song.inLibrary,
    })),
  };
}

/**
 * Tracks in the library that match `query`. The server matches the query
 * against the title, artist and album separately, so a query that joins an
 * artist and a title finds nothing.
 */
export async function searchLibraryTracks(query: string, limit = 30) {
  return (await searchLibrary(query, limit)).tracks;
}

/**
 * Library artists, albums and songs and the user's own flows and playlists
 * that match `query`, up to `limit` of each, with the query they answer. The
 * server allows at most 30.
 */
export async function searchLibrary(query: string, limit = 30) {
  const { artists, albums, tracks, playlists } =
    await api.get<LibrarySearchResponse>("/search/library", {
      params: { q: query, limit },
    });
  return { query, artists, albums, tracks, playlists };
}

/** What a Spotify, Apple Music, TIDAL, Deezer or YouTube Music link names. */
export async function resolveStreamingLink(url: string) {
  return api.get<StreamingLink>("/search/link", { params: { url } });
}

export async function addArtist(params: AddArtistRequest) {
  return api.post<AddArtistResponse>("/library/artists", params);
}

export async function getTagSuggestions(query: string, limit = 10) {
  const { tags } = await api.get<TagSuggestionsResponse>("/discover/tags", {
    params: { q: query, limit },
  });
  return tags;
}

export async function getArtistsByTag(
  tag: string,
  scope: TagSearchScope = "all",
  limit = 24,
  offset = 0,
) {
  return api.get<TagArtistsResponse>("/discover/by-tag", {
    params: { tag, scope, limit, offset },
  });
}

export async function getSimilarArtists(mbid: string, limit = 10) {
  const { artists } = await api.get<SimilarArtistsResponse>(
    `/artists/${mbid}/similar`,
    {
      params: { limit },
    },
  );
  return artists;
}

export async function getDiscovery() {
  return api.get<DiscoveryResponse>("/discover");
}

export async function getRecentlyAdded() {
  return api.get<RecentlyAddedResponse>("/library/recent");
}

export async function getRecentReleases() {
  return api.get<RecentReleasesResponse>("/library/recent-releases");
}

/** One page of the web's Releases page: released newest first, upcoming soonest first. */
export async function getReleaseFeed(
  when: ReleaseWindow,
  offset: number,
  limit: number,
) {
  return api.get<ReleaseFeedResponse>("/library/releases", {
    params: { when, offset, limit },
  });
}

export async function getEditorialShelf(scope?: EditorialShelfScope) {
  return api.get<EditorialShelfResponse>("/discover/playlists", {
    params: scope ? { scope } : undefined,
  });
}

export async function getMadeForYou() {
  return api.get<MadeForYouResponse>("/discover/playlists/made-for-you");
}

export async function getEditorialPlaylist(
  provider: BrowseProvider,
  playlistId: string,
) {
  return api.get<EditorialPlaylist>(
    `/discover/playlists/${encodeURIComponent(provider)}/${encodeURIComponent(playlistId)}`,
  );
}

export async function addEditorialPlaylistToLibrary(
  provider: BrowseProvider,
  playlistId: string,
) {
  return api.post<EditorialLibraryAddResponse>(
    `/discover/playlists/${encodeURIComponent(provider)}/${encodeURIComponent(playlistId)}/library`,
  );
}

export async function getEditorialLinks(params: {
  artist: string;
  album?: string | null;
  albumId?: string | null;
}) {
  return api.get<EditorialLinks>("/discover/playlists/links", {
    params,
  });
}

export async function getTrendingCharts() {
  return api.get<TrendingChartsResponse>("/discover/trending");
}

export async function getTrendingGenreChart(genreId: string) {
  return api.get<TrendingGenreChart>(
    `/discover/trending/genres/${encodeURIComponent(genreId)}`,
  );
}

export async function getNearbyShows({
  zip,
  country,
}: {
  zip?: string;
  country?: string;
} = {}): Promise<NearbyShowsResponse> {
  const params: Record<string, string> = {};
  if (zip) params.zip = zip;
  if (country) params.country = country;
  return api.get<NearbyShowsResponse>("/discover/nearby-shows", {
    params: Object.keys(params).length > 0 ? params : undefined,
  });
}

import { isValidMbid } from "@/lib/blocklist";
import type {
  CommunityPlaylistsResponse,
  ExplorePage,
  ExploreTopic,
  PlaylistDirectoryGenre,
} from "@/lib/types/explore";
import type { DiscoveryFeedbackEntry } from "@/lib/types/discovery-feedback";
import type {
  DiscoveryArtist,
  EditorialPlaylistSummary,
  MadeForYouResponse,
} from "@/lib/types/search";

/** Cards in one of For You's artist rows, which slice one list in turn. */
export const ARTIST_ROW_SIZE = 12;
/** Keep Exploring's page shows this many more at a time, as the web does. */
export const KEEP_EXPLORING_PAGE_SIZE = 36;
export const PLAYLIST_RAIL_SIZE = 16;

/** One artist row's slice: Recommended, More Artists, then Keep Exploring. */
export function artistRow<T>(artists: readonly T[], row: 0 | 1 | 2): T[] {
  return artists.slice(row * ARTIST_ROW_SIZE, (row + 1) * ARTIST_ROW_SIZE);
}

type ArtistFields = { id?: string | null; name?: string | null };

function artistIdentity({ id, name }: ArtistFields) {
  const key = id?.trim().toLowerCase() ?? "";
  return {
    mbid: isValidMbid(key) ? key : null,
    id: key && !isValidMbid(key) ? key : null,
    name: name?.trim().toLowerCase() || null,
  };
}

/** Aurral's artist match keys: by MBID, by id, and by name. */
export function artistMatchKeys(artist: ArtistFields): string[] {
  const { mbid, id, name } = artistIdentity(artist);
  return [
    ...(mbid ? [`mbid:${mbid}`] : []),
    ...(id ? [`id:${id}`] : []),
    ...(name ? [`name:${name}`] : []),
    ...(name && !mbid ? [`unidentified:${name}`] : []),
  ];
}

/** An artist with an MBID matches a name only from an entry that had none. */
export function matchesArtistKeys(
  artist: ArtistFields,
  keys: ReadonlySet<string>,
): boolean {
  if (keys.size === 0) return false;
  const { mbid, id, name } = artistIdentity(artist);
  const probes = [
    ...(mbid ? [`mbid:${mbid}`] : []),
    ...(id ? [`id:${id}`] : []),
    ...(name ? [`${mbid ? "unidentified" : "name"}:${name}`] : []),
  ];
  return probes.some((key) => keys.has(key));
}

/** Blocked artists, and those turned down with Don't Recommend. */
export function hiddenArtistKeys(
  feedback: readonly DiscoveryFeedbackEntry[] | undefined,
): Set<string> {
  return new Set(
    (feedback ?? [])
      .filter(
        (entry) =>
          entry.action === "block_artist" ||
          (entry.action === "less_like_this" &&
            entry.sourceContext === "dont_recommend"),
      )
      .flatMap((entry) =>
        artistMatchKeys({ id: entry.artistId, name: entry.artistName }),
      ),
  );
}

/**
 * Adds `incoming` to `artists`, skipping hidden ones and repeats. Returns
 * whether any was added.
 */
export function appendArtists(
  artists: DiscoveryArtist[],
  seen: Set<string>,
  incoming: readonly DiscoveryArtist[],
  hidden: ReadonlySet<string>,
): boolean {
  const before = artists.length;
  for (const artist of incoming) {
    if (matchesArtistKeys(artist, hidden) || matchesArtistKeys(artist, seen)) {
      continue;
    }
    artists.push(artist);
    for (const key of artistMatchKeys(artist)) seen.add(key);
  }
  return artists.length > before;
}

/** Up to 12 shown artists not yet used as seeds, for the next page. */
export function nextExploreSeeds(
  artists: readonly DiscoveryArtist[],
  consumed: ReadonlySet<string>,
): string[] {
  const seeds: string[] = [];
  for (const artist of artists) {
    if (artist.id && !consumed.has(artist.id)) seeds.push(artist.id);
    if (seeds.length === 12) break;
  }
  return seeds;
}

/** Each genre's top artist first, then the rest, at most 16. */
export function artistsToExplore(
  recommendations: readonly DiscoveryArtist[],
  hidden: ReadonlySet<string>,
): DiscoveryArtist[] {
  const artists = recommendations.filter(
    (artist) => !matchesArtistKeys(artist, hidden),
  );
  // Each genre's first, and so best-ranked, artist.
  const byGenre = new Map<string | undefined, DiscoveryArtist>();
  for (const artist of artists) {
    const genre = artist.tags?.[0] || artist.matchedTags[0];
    if (!byGenre.has(genre)) byGenre.set(genre, artist);
  }
  return [...new Set([...byGenre.values(), ...artists])].slice(0, 16);
}

/** Each row's first two playlists, then recommendations no row lists. */
export function playlistHighlights(
  sections: ExplorePage["sections"],
  recommendations: readonly EditorialPlaylistSummary[],
): EditorialPlaylistSummary[] {
  const featured = [0, 1].flatMap((index) =>
    sections.flatMap(({ playlists }) => playlists.slice(index, index + 1)),
  );
  const listed = new Set(
    sections.flatMap(({ playlists }) => playlists.map((p) => p.id)),
  );
  return [
    ...featured,
    ...recommendations.filter((p) => !listed.has(p.id)),
  ].slice(0, 12);
}

/** Puts each recommended community playlist in every fourth place from the third. */
export function withCommunityPicks(
  playlists: readonly EditorialPlaylistSummary[],
  community: readonly EditorialPlaylistSummary[],
  recommended: readonly string[],
): EditorialPlaylistSummary[] {
  const mixed = [...playlists];
  const byId = new Map(community.map((playlist) => [playlist.id, playlist]));
  recommended.forEach((id, index) => {
    const pick = byId.get(id);
    if (pick) mixed.splice(2 + index * 4, 0, pick);
  });
  return mixed;
}

/**
 * Playlists You Might Like: Explore's recommendations, with a personal playlist
 * in every third place and the community picks mixed in.
 */
export function playlistsForYou(
  recommendations: readonly EditorialPlaylistSummary[],
  personal: readonly EditorialPlaylistSummary[],
  community: CommunityPlaylistsResponse | undefined,
): EditorialPlaylistSummary[] {
  const playlists = [...recommendations];
  personal.forEach((playlist, index) => {
    playlists.splice(index * 3, 0, playlist);
  });
  return community
    ? withCommunityPicks(playlists, community.playlists, community.recommended)
    : playlists;
}

/** A row, and whether it holds more than the rail shows. */
export function sectionPlaylists(page: ExplorePage, id: string) {
  const section = page.sections.find((s) => s.id === id);
  if (!section) return null;
  return {
    section,
    playlists: section.playlists,
    hasMore: section.total > section.playlists.length,
  };
}

/** Hours the web's listening periods start, when the time-of-day mixes change. */
const LISTENING_PERIOD_HOURS = [5, 12, 17, 22];

export function untilNextListeningPeriod(now = new Date()): number {
  const next = new Date(now);
  const hour = LISTENING_PERIOD_HOURS.find((start) => start > now.getHours());
  next.setHours(hour ?? 24 + LISTENING_PERIOD_HOURS[0], 0, 0, 0);
  return next.getTime() - now.getTime();
}

const MIX_ORDER = [
  "time-",
  "on-repeat",
  "era-",
  "rewind",
  "rediscover",
  "unplayed",
];

const MIX_CAPTIONS = new Map([
  ["on-repeat", "Monthly favorites"],
  ["rewind", "Earlier this year"],
  ["rediscover", "Old favorites"],
  ["unplayed", "Unheard tracks"],
]);

/** From Your Library: the listener's mixes that have songs, in the web's order. */
export function libraryMixes(
  madeForYou: MadeForYouResponse | undefined,
): EditorialPlaylistSummary[] {
  const mixes = (madeForYou?.mixes ?? []).filter((mix) => mix.trackCount > 0);
  const lead = MIX_ORDER.flatMap(
    (prefix) => mixes.find((mix) => mix.id.startsWith(prefix)) ?? [],
  );
  return [...new Set([...lead, ...mixes])];
}

export function mixCaption(mix: EditorialPlaylistSummary): string | null {
  return MIX_CAPTIONS.get(mix.id) ?? mix.description;
}

const CHANNEL_IDS = new Set(["moods", "scenes", "labels"]);
const CHANNEL_PREFIXES = [
  "genre-",
  "channel-",
  "mood-",
  "moment-",
  "decade-",
  "playlist-",
];

/** A mood, genre, decade, scene or label page, or a hub listing them. */
export function isExploreChannel(id: string): boolean {
  return (
    CHANNEL_IDS.has(id) ||
    CHANNEL_PREFIXES.some((prefix) => id.startsWith(prefix))
  );
}

/** Moods, Scenes and Labels list only playlists, with no artists or albums. */
export function isExploreHub(id: string): boolean {
  return CHANNEL_IDS.has(id);
}

/**
 * A genre or decade page's picks, with community playlists of the same style
 * mixed in, one per curator.
 */
export function channelPicks(
  page: ExplorePage,
  community: CommunityPlaylistsResponse | undefined,
): EditorialPlaylistSummary[] {
  const picks = page.sections.find((s) => s.id === "picks")?.playlists ?? [];
  const styles = community?.styles;
  if (!styles || (!page.genre && !page.decade)) return picks;
  const curators = new Set<string>();
  const hits = community.playlists.filter((playlist) => {
    const style = styles[playlist.id];
    if (!style || !playlist.curator || curators.has(playlist.curator)) {
      return false;
    }
    const matches =
      (page.genre && style.genres.includes(page.genre)) ||
      (page.decade && style.decades.includes(page.decade));
    if (!matches) return false;
    curators.add(playlist.curator);
    return true;
  });
  return withCommunityPicks(
    picks,
    hits,
    hits.slice(0, 4).map((playlist) => playlist.id),
  );
}

/** Albums on a genre or decade page, once each. */
export function channelAlbums(page: ExplorePage) {
  return [
    ...new Map(page.music.map((entry) => [entry.albumId, entry])).values(),
  ];
}

/** Artists on a genre or decade page, once each. */
export function channelArtists(page: ExplorePage) {
  return [
    ...new Map(page.music.map((entry) => [entry.artistId, entry])).values(),
  ];
}

/**
 * Explore search's tiles: moods, genres and decades whose name holds the
 * query, an exact name first, at most ten.
 */
export function matchingExploreTopics(
  query: string,
  page: ExplorePage | null | undefined,
  directory: readonly PlaylistDirectoryGenre[] | undefined,
): ExploreTopic[] {
  const lower = query.trim().toLowerCase();
  if (!lower) return [];
  const pool: ExploreTopic[] = [
    ...(page?.moods ?? []),
    ...(page?.genres ?? []),
    ...(page?.decades ?? []),
    ...(directory ?? []).map(({ key, name }) => ({
      id: `genre-${key}`,
      name,
      image: null,
    })),
  ];
  const seen = new Set<string>();
  const matches = pool.filter((topic) => {
    if (seen.has(topic.id) || !topic.name.toLowerCase().includes(lower)) {
      return false;
    }
    seen.add(topic.id);
    return true;
  });
  return matches
    .sort(
      (a, b) =>
        Number(b.name.toLowerCase() === lower) -
        Number(a.name.toLowerCase() === lower),
    )
    .slice(0, 10);
}

/** The All Genres list, by first letter. */
export function genresByLetter(directory: readonly PlaylistDirectoryGenre[]) {
  const groups = new Map<string, PlaylistDirectoryGenre[]>();
  for (const genre of directory) {
    const letter = genre.name[0]?.match(/[a-z]/i)?.[0]?.toUpperCase() ?? "#";
    groups.set(letter, [...(groups.get(letter) ?? []), genre]);
  }
  return [...groups]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([letter, genres]) => ({
      title: letter,
      data: genres.sort((a, b) => a.name.localeCompare(b.name)),
    }));
}

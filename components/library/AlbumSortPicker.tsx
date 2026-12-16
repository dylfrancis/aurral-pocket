import type { IconKey } from "@/constants/icons";

export type AlbumSortMode =
  | "date-desc"
  | "date-asc"
  | "name-asc"
  | "name-desc"
  | "missing"
  | "popularity-desc"
  | "popularity-asc";

/** Orders only the server can make. */
type ServerOnlySortMode = "played" | "plays" | "released" | "favorited";

/** Sorts for the whole-library album grid, done by the server. */
export type LibraryAlbumSortMode =
  | "name-asc"
  | "name-desc"
  | "artist-asc"
  | "artist-desc"
  | "newest"
  | "random"
  | ServerOnlySortMode;

const SAVED_ALBUM_SORTS = [
  "name-asc",
  "name-desc",
  "artist-asc",
  "artist-desc",
  "newest",
] as const satisfies readonly LibraryAlbumSortMode[];

/** Sorts for saved albums, done on the phone with no plays or favorites. */
export type SavedAlbumSortMode = (typeof SAVED_ALBUM_SORTS)[number];

/** Saved favorite albums can also go newest favorite first. */
export type SavedFavoriteAlbumSortMode = SavedAlbumSortMode | "favorited";

/** Sorts for the songs list, done by the server, which can't shuffle songs. */
export type LibrarySongSortMode = Exclude<LibraryAlbumSortMode, "random">;

/**
 * Sorts for the artist list. Alphabetical, Recently Added, Album Count and
 * Random are done on the phone over the whole list; the server can't shuffle
 * artists.
 */
export type LibraryArtistSortMode =
  "alpha" | "recent" | "albums" | "random" | ServerOnlySortMode;

/** Sorts for the genres list, done on the phone. */
export type GenreSortMode =
  "name-asc" | "name-desc" | "most-tracks" | "most-albums" | "most-artists";

/** Sorts for the playlists list, done on the phone. */
export type PlaylistSortMode =
  "played" | "edited" | "date-desc" | "date-asc" | "name-asc" | "name-desc";

export type SortOption<Key extends string = AlbumSortMode> = {
  key: Key;
  label: string;
  icon: IconKey;
};

const NAME_ASC: SortOption<"name-asc"> = {
  key: "name-asc",
  label: "Name A-Z",
  icon: "alphabetical",
};

const NAME_DESC: SortOption<"name-desc"> = {
  key: "name-desc",
  label: "Name Z-A",
  icon: "alphabetical",
};

const NEWEST_FIRST: SortOption<"date-desc"> = {
  key: "date-desc",
  label: "Newest First",
  icon: "newest",
};

const OLDEST_FIRST: SortOption<"date-asc"> = {
  key: "date-asc",
  label: "Oldest First",
  icon: "calendar",
};

export const ALBUM_SORT_OPTIONS: SortOption[] = [
  NEWEST_FIRST,
  OLDEST_FIRST,
  NAME_ASC,
  NAME_DESC,
  {
    key: "missing",
    label: "Missing",
    icon: "download",
  },
];

export const RELEASE_SORT_OPTIONS: SortOption[] = [
  ...ALBUM_SORT_OPTIONS.filter((option) => option.key !== "missing"),
  {
    key: "popularity-desc",
    label: "Most Popular",
    icon: "trending",
  },
  {
    key: "popularity-asc",
    label: "Least Popular",
    icon: "trendingDown",
  },
];

const RECENTLY_ADDED = {
  label: "Recently Added",
  icon: "time",
} as const;

const RECENTLY_PLAYED: SortOption<"played"> = {
  key: "played",
  label: "Recently Played",
  icon: "recentlyPlayed",
};

const MOST_PLAYED: SortOption<"plays"> = {
  key: "plays",
  label: "Most Played",
  icon: "mostPlayed",
};

const NEWEST_RELEASE: SortOption<"released"> = {
  key: "released",
  label: "Newest Release",
  icon: "newest",
};

const RANDOM: SortOption<"random"> = {
  key: "random",
  label: "Random",
  icon: "shuffle",
};

/** Offered only while a list shows favorites: the server needs `favorite`. */
const RECENTLY_FAVORITED: SortOption<"favorited"> = {
  key: "favorited",
  label: "Recently Favorited",
  icon: "favorite",
};

const BY_ARTIST: SortOption<"artist-asc" | "artist-desc">[] = [
  {
    key: "artist-asc",
    label: "Artist A-Z",
    icon: "artist",
  },
  {
    key: "artist-desc",
    label: "Artist Z-A",
    icon: "artist",
  },
];

export const LIBRARY_ALBUM_SORT_OPTIONS: SortOption<LibraryAlbumSortMode>[] = [
  NAME_ASC,
  NAME_DESC,
  ...BY_ARTIST,
  { key: "newest", ...RECENTLY_ADDED },
  RECENTLY_PLAYED,
  MOST_PLAYED,
  NEWEST_RELEASE,
  RANDOM,
  RECENTLY_FAVORITED,
];

export const LIBRARY_SONG_SORT_OPTIONS = LIBRARY_ALBUM_SORT_OPTIONS.filter(
  (option): option is SortOption<LibrarySongSortMode> => option !== RANDOM,
);

/** The Favorites screen's sorts, newest favorite first as on the web. */
export const FAVORITE_SORT_OPTIONS: SortOption<LibrarySongSortMode>[] = [
  RECENTLY_FAVORITED,
  ...LIBRARY_SONG_SORT_OPTIONS.filter(
    (option) => option !== RECENTLY_FAVORITED,
  ),
];

/** The album sorts the phone can do over saved albums. */
export const SAVED_ALBUM_SORT_OPTIONS = LIBRARY_ALBUM_SORT_OPTIONS.filter(
  (option): option is SortOption<SavedAlbumSortMode> =>
    (SAVED_ALBUM_SORTS as readonly string[]).includes(option.key),
);

/**
 * The phone's sorts over saved favorite albums. Recently Favorited is the
 * order Favorites last read them in.
 */
export const SAVED_FAVORITE_ALBUM_SORT_OPTIONS: SortOption<SavedFavoriteAlbumSortMode>[] =
  [RECENTLY_FAVORITED, ...SAVED_ALBUM_SORT_OPTIONS];

export const LIBRARY_ARTIST_SORT_OPTIONS: SortOption<LibraryArtistSortMode>[] =
  [
    {
      key: "alpha",
      label: "Alphabetical",
      icon: "alphabetical",
    },
    { key: "recent", ...RECENTLY_ADDED },
    {
      key: "albums",
      label: "Album Count",
      icon: "album",
    },
    RECENTLY_PLAYED,
    MOST_PLAYED,
    NEWEST_RELEASE,
    RANDOM,
    RECENTLY_FAVORITED,
  ];

export const GENRE_SORT_OPTIONS: SortOption<GenreSortMode>[] = [
  NAME_ASC,
  NAME_DESC,
  {
    key: "most-tracks",
    label: "Most Tracks",
    icon: "song",
  },
  {
    key: "most-albums",
    label: "Most Albums",
    icon: "album",
  },
  {
    key: "most-artists",
    label: "Most Artists",
    icon: "artist",
  },
];

/**
 * The playlists list's sorts. Recently Played goes by plays started on this
 * phone; Newest and Oldest go by when each was made.
 */
export const PLAYLIST_SORT_OPTIONS: SortOption<PlaylistSortMode>[] = [
  RECENTLY_PLAYED,
  {
    key: "edited",
    label: "Recently Edited",
    icon: "edit",
  },
  NEWEST_FIRST,
  OLDEST_FIRST,
  NAME_ASC,
  NAME_DESC,
];

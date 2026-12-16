jest.mock("@/lib/api/client", () => ({
  ...jest.requireActual("@/lib/api/client"),
  api: { get: jest.fn(), post: jest.fn() },
}));

let mockOffline = false;
jest.mock("@/lib/offline/network", () => ({
  ...jest.requireActual("@/lib/offline/network"),
  isOffline: () => mockOffline,
  useIsOffline: () => mockOffline,
}));

jest.mock("@/lib/player/player", () => ({
  playAlbumFromTrack: jest.fn(() => Promise.resolve(true)),
  playQueueFrom: jest.fn(() => Promise.resolve(true)),
  playNextInQueue: jest.fn(),
  addToQueue: jest.fn(),
  useCurrentTrack: () => null,
  usePlaybackState: () => "stopped",
}));

jest.mock("@/hooks/library/use-library-view", () =>
  require("@/test-support/library-view"),
);

jest.mock("@/hooks/auth/use-has-permission", () => ({
  useHasPermission: () => () => false,
}));

// Library home reads the account's tab bar, and Favorite Albums reads only
// once signed in.
jest.mock("@/contexts/auth-context", () => ({
  useAuth: () => ({
    user: { id: 1 },
    serverUrl: "https://music.example",
    token: "token",
  }),
}));

jest.mock("@/components/player/MiniPlayerHost", () => ({
  MiniPlayerHost: ({ children }: { children: React.ReactNode }) => children,
}));

jest.mock("@shopify/flash-list", () => {
  const { FlatList } = require("react-native");
  return { FlashList: FlatList };
});

jest.mock("@/components/library/CoverArtImage", () => ({
  CoverArtImage: () => null,
}));

// The home's album rails draw Reanimated skeletons, which renderRouter's mock
// can't run. No test here reads them.
jest.mock("@/components/library/LibraryAlbumRail", () => ({
  LibraryAlbumRail: () => null,
}));

jest.mock("@/components/flow/AddToPlaylistSheet", () => ({
  AddToPlaylistSheet: () => null,
  useAddToPlaylist: () => ({
    canAddToPlaylist: false,
    track: null,
    open: jest.fn(),
    close: jest.fn(),
  }),
}));

import React from "react";
import { Text } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import {
  act,
  fireEvent,
  renderRouter,
  screen,
  waitFor,
} from "expo-router/testing-library";
import * as Burnt from "burnt";
import { IS_IOS } from "@/constants/platform";
import { showsMenuCheck } from "@/test-support/menu-action";
import LibraryLayout from "@/app/(app)/(tabs)/(library)/_layout";
import LibraryFavoritesScreen, {
  ErrorBoundary,
} from "@/app/(app)/(tabs)/(library)/favorites";
import LibraryHome from "@/app/(app)/(tabs)/(library)/index";
import FavoriteAlbumsRoute from "@/app/(app)/(tabs)/(favorites,library)/favorite-albums";
import ArtistFavoritesScreen from "@/app/(app)/(tabs)/(activity,discover,favorites,flow,library,offline,playlists,recent,search)/artist/favorites";
import { ApiError, api, setAuthToken, setBaseUrl } from "@/lib/api/client";
import { playQueueFrom } from "@/lib/player/player";
import {
  applyFavorites,
  forgetSavedLibrary,
  setFavoritesSave,
  setSavedLibraryUser,
} from "@/lib/offline/saved-library";
import { libraryKeys } from "@/lib/query-keys";
import type {
  Album,
  AlbumTrack,
  LibraryAlbumsParams,
} from "@/lib/types/library";
import { resetFileSystem } from "@/test-support/expo-file-system";

const mockGet = api.get as jest.Mock;
const mockPost = api.post as jest.Mock;

// Raw Library rows, as GET /library sends them to a signed-in user.
const SIGUR_ROS = {
  id: 1,
  name: "Sigur Ros",
  identityKey: "mbid:sigur-ros",
  mbid: "sigur-ros",
  userFavorite: true,
};
const TEST_ARTIST = {
  id: 3,
  name: "Test Artist",
  identityKey: "mbid:test-artist",
  mbid: "test-artist",
  userFavorite: false,
};
const FIRST_ALBUM = {
  id: 4,
  artistId: 3,
  title: "First Album",
  identityKey: "release-group:first-album",
  coverUrl: "/api/library/albums/4/cover",
  mbid: "first-album",
  userFavorite: false,
};
const SECOND_ALBUM = {
  id: 8,
  artistId: 3,
  title: "Second Album",
  identityKey: "release-group:second-album",
  userFavorite: true,
};

function song(id: number, title: string, artistName = "Test Artist") {
  return {
    id,
    title,
    artistName,
    identityKey: `recording:${title.toLowerCase().replace(/ /g, "-")}`,
    albums: [{ albumId: 4, trackNumber: 1 }],
    files: [{ id, albumId: 4, available: true }],
    userFavorite: true,
  };
}

type Kind = "artists" | "albums" | "tracks";
type Rows = { artists?: object[]; albums?: object[]; tracks?: object[] };

/** One page of a section, with the rows its items name. */
function libraryPage(
  kind: Kind,
  rows: Rows = {},
  { page = 1, total = rows[kind]?.length ?? 0 } = {},
) {
  return {
    kind,
    page,
    pageSize: 100,
    total,
    hasMore: page * 100 < total,
    artists: [],
    albums: [],
    tracks: [],
    ...rows,
  };
}

const FAVORITE_PAGES: Record<Kind, ReturnType<typeof libraryPage>> = {
  artists: libraryPage("artists", { artists: [SIGUR_ROS] }),
  albums: libraryPage("albums", {
    albums: [SECOND_ALBUM],
    artists: [TEST_ARTIST],
  }),
  tracks: libraryPage("tracks", {
    tracks: [song(30, "First Song")],
    albums: [FIRST_ALBUM],
    artists: [TEST_ARTIST],
  }),
};

type Params = Record<string, string>;

/** Answer each section's favorites read with `pages`, by kind and page. */
function answerFavorites(
  pages: Partial<Record<Kind, ReturnType<typeof libraryPage>[]>> = {},
) {
  mockGet.mockImplementation((url: string, config?: { params?: Params }) => {
    const params = config?.params ?? {};
    const kind = params.kind as Kind;
    // The unpaged read a song's sheet takes Add or Remove from.
    if (url === "/library/favorites") {
      const tracks = (pages.tracks ?? [FAVORITE_PAGES.tracks]).flatMap(
        (page) => page.tracks as { identityKey: string }[],
      );
      return Promise.resolve({
        songIds: tracks.map((track) => `song:${track.identityKey}`),
        library: { tracks },
      });
    }
    if (url !== "/library") return Promise.resolve({});
    if (params.favorite !== "true") {
      return Promise.resolve(libraryPage(kind));
    }
    const sectionPages = pages[kind] ?? [FAVORITE_PAGES[kind]];
    const page =
      sectionPages[Number(params.page) - 1] ??
      libraryPage(kind, {}, { page: Number(params.page) });
    return Promise.resolve(page);
  });
}

const favoriteReads = () =>
  mockGet.mock.calls
    .filter(
      ([url, config]) =>
        url === "/library" && config?.params?.favorite === "true",
    )
    .map(([, config]) => config.params as Params);

// The native header and search bar render no text a query could find.
const nativeElements = (type: string) =>
  screen.container.queryAll((node) => node.type === type);

type ScreenNode = ReturnType<typeof screen.getByText>;

/** A node's text, nested Text included, as it reads on screen. */
const textOf = (node: ScreenNode | string): string =>
  typeof node === "string" ? node : node.children.map(textOf).join("");

/** A section's heading, which reads its name and then how many it holds. */
const heading = (name: string) =>
  screen.queryByText(new RegExp(`^${name}\\s+\\d+$`));

/** Removes a song through its three dots, the row's only favorite action. */
async function removeSong(title: string) {
  await fireEvent.press(
    await screen.findByLabelText(`More actions for ${title}`),
  );
  await act(async () => {
    fireEvent.press(screen.getByText("Remove from Favorites"));
  });
}

const androidMenuNodes = () =>
  screen.container.queryAll((node) => !!node.props.onItemPressed);

type HeaderMenuItem = { title: string; isOn: boolean; press: () => void };

// iOS hands the menu to the native header as data, and Android renders it as
// Compose views. press() is what a real tap on the item fires on each.
function headerMenuItems(): HeaderMenuItem[] {
  if (!IS_IOS) {
    return androidMenuNodes().map((item) => ({
      title: item.queryAll((node) => typeof node.props.text === "string")[0]
        .props.text,
      isOn: showsMenuCheck(item),
      press: () => item.props.onItemPressed({ nativeEvent: {} }),
    }));
  }
  type IosMenuItem = {
    title: string;
    state?: "on" | "off";
    menuId: string;
    items?: IosMenuItem[];
  };
  const flattenMenu = (items: IosMenuItem[] = []): IosMenuItem[] =>
    items.flatMap((item) => (item.items ? flattenMenu(item.items) : [item]));
  return nativeElements("RNSScreenStackHeaderConfig").flatMap((header) =>
    flattenMenu(header.props.headerRightBarButtonItems?.[0]?.menu.items).map(
      (item) => ({
        title: item.title,
        isOn: item.state === "on",
        press: () =>
          header.props.onPressHeaderBarButtonMenuItem({
            nativeEvent: { menuId: item.menuId },
          }),
      }),
    ),
  );
}

type MenuData = { title?: string; items?: MenuData[]; menu?: MenuData };
const menuTitles = (items: MenuData[] = []): string[] =>
  items.flatMap((item) => [
    ...(item.title ? [item.title] : []),
    ...menuTitles(item.menu?.items ?? item.items),
  ]);

// Every header menu's titles: headerMenuItems reads only the first on iOS.
function allHeaderMenuTitles(): string[] {
  if (!IS_IOS) return headerMenuItems().map((item) => item.title);
  return nativeElements("RNSScreenStackHeaderConfig").flatMap((header) =>
    menuTitles(header.props.headerRightBarButtonItems),
  );
}

async function chooseSort(title: string) {
  const { press } = headerMenuItems().find((item) => item.title === title)!;
  await act(async () => press());
}

const OtherRoute = () => null;

function FavoriteArtistsStub() {
  const { sort } = useLocalSearchParams<{ sort: string }>();
  return <Text>{`Every favorite artist, by ${sort}`}</Text>;
}

function makeClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false, gcTime: 0 },
    },
  });
}

async function openFavorites(initialUrl = "/favorites", client = makeClient()) {
  await renderRouter(
    {
      _layout: LibraryLayout,
      favorites: {
        default: LibraryFavoritesScreen,
        ErrorBoundary,
      },
      index: LibraryHome,
      "album/[ref]": () => <Text>The album page</Text>,
      "artist/[mbid]": () => <Text>The artist page</Text>,
      // The layout's other screens, so it finds every route it names.
      artists: OtherRoute,
      albums: OtherRoute,
      songs: OtherRoute,
      genres: OtherRoute,
      "genre/[genre]": OtherRoute,
      blocklist: OtherRoute,
      offline: OtherRoute,
      playlists: OtherRoute,
      "playlist-edit": OtherRoute,
      "artist/favorites": ArtistFavoritesScreen,
      "favorite-albums": FavoriteAlbumsRoute,
      "favorite-artists": FavoriteArtistsStub,
      "artist/albums": OtherRoute,
      "artist/releases": OtherRoute,
      "release/[mbid]": OtherRoute,
    },
    {
      initialUrl,
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  answerFavorites();
  mockPost.mockResolvedValue({ changedIds: [] });
});

describe("favorites screen", () => {
  describe("search", () => {
    const searchBar = () =>
      screen.container.queryAll((node) => node.type === "RNSSearchBar")[0];
    const search = async (text: string) => {
      await act(async () => {
        searchBar().props.onChangeText({ nativeEvent: { text } });
      });
    };
    const SECTIONS = ["Artists", "Albums", "Songs"];
    const ALL_ROWS = [
      "Artists",
      "Sigur Ros",
      "Albums",
      "Second Album",
      "Songs",
      "First Song",
    ];
    const visibleRows = () =>
      ALL_ROWS.filter((title) =>
        SECTIONS.includes(title) ? heading(title) : screen.queryByText(title),
      );

    it.each([
      ["an artist's name", "sigur", ["Artists", "Sigur Ros"]],
      ["an album's title", "SECOND", ["Albums", "Second Album"]],
      ["a song's title", "first song", ["Songs", "First Song"]],
      ["the album a song is on", "first album", ["Songs", "First Song"]],
      [
        "the artist on albums and songs",
        "test artist",
        ["Albums", "Second Album", "Songs", "First Song"],
      ],
    ])("finds favorites by %s", async (_field, text, rows) => {
      await openFavorites();
      await screen.findByText("Sigur Ros");

      await search(text);

      expect(visibleRows()).toEqual(rows);
    });

    it("says so when nothing matches", async () => {
      await openFavorites();
      await screen.findByText("Sigur Ros");

      await search("  polka ");

      expect(visibleRows()).toEqual([]);
      expect(screen.getByText("No results matching “polka”")).toBeTruthy();
    });

    it("keeps the search handler and Sort menu stable, so typing can't rebuild the header", async () => {
      await openFavorites();
      await screen.findByText("Sigur Ros");
      const nativeHeaderProps = () => ({
        menu: IS_IOS
          ? nativeElements("RNSScreenStackHeaderConfig")[0].props
              .headerRightBarButtonItems
          : androidMenuNodes()[0].props.onItemPressed,
        onChangeText: searchBar().props.onChangeText,
      });
      const before = nativeHeaderProps();
      expect(before.menu).toBeDefined();

      await search("sigur");

      expect(nativeHeaderProps().menu).toBe(before.menu);
      expect(nativeHeaderProps().onChangeText).toBe(before.onChangeText);
    });

    it("brings every row back when the search is cleared", async () => {
      await openFavorites();
      await screen.findByText("Sigur Ros");

      await search("polka");
      await search("");

      expect(visibleRows()).toEqual(ALL_ROWS);
    });
  });

  it("opens from the library home", async () => {
    await openFavorites("/");

    await fireEvent.press(await screen.findByText("Favorites"));

    expect(await screen.findByText("Second Album")).toBeTruthy();
  });

  it("narrows to one artist's albums and tracks from its artist page", async () => {
    await openFavorites("/artist/favorites?artistId=3");
    await screen.findByText("First Song");

    expect(
      favoriteReads().map(({ kind, artistId }) => ({ kind, artistId })),
    ).toEqual([
      { kind: "albums", artistId: "3" },
      { kind: "tracks", artistId: "3" },
    ]);
    expect(screen.queryByText("Artists")).toBeNull();
    expect(screen.getByText("Second Album")).toBeTruthy();
    // Saving keeps every favorite, not one artist's.
    expect(allHeaderMenuTitles()).not.toContain("Save Songs");
  });

  it("plays every song on the favorite albums when no song is a favorite", async () => {
    setBaseUrl("https://music.example");
    setAuthToken("token");
    answerFavorites({ tracks: [libraryPage("tracks")] });
    const answerFavoriteReads = mockGet.getMockImplementation()!;
    const albumSong = (id: number, title: string, trackNumber: number) => ({
      id,
      title,
      artistName: "Test Artist",
      identityKey: `recording:${title.toLowerCase()}`,
      albums: [{ albumId: 8, trackNumber }],
      files: [{ id, albumId: 8, available: true }],
    });
    mockGet.mockImplementation((url: string, config?: { params?: Params }) =>
      config?.params?.albumId === "8"
        ? Promise.resolve(
            libraryPage("tracks", {
              tracks: [albumSong(82, "Closer", 2), albumSong(81, "Opener", 1)],
              albums: [SECOND_ALBUM],
            }),
          )
        : answerFavoriteReads(url, config),
    );
    await openFavorites("/artist/favorites?artistId=3");
    await screen.findByText("Second Album");

    await fireEvent.press(screen.getByLabelText("Shuffle Favorites"));

    const [queue, , context] = (playQueueFrom as jest.Mock).mock.calls[0];
    expect(queue.map((item: { title: string }) => item.title)).toEqual([
      "Opener",
      "Closer",
    ]);
    expect(queue[0].album).toBe("Second Album");
    expect(context).toMatchObject({ albumTitle: "Favorites" });
    expect((playQueueFrom as jest.Mock).mock.calls[0][3]).toEqual({
      shuffle: true,
    });
  });

  it("offers saving every favorite to the phone", async () => {
    await openFavorites();
    await screen.findByText("First Song");

    expect(allHeaderMenuTitles()).toContain("Save Songs");
  });

  it("lists artists, then albums, then songs, each under a heading with its count", async () => {
    await openFavorites();
    await screen.findByText("Sigur Ros");

    const rowTitles = [
      "Artists  1",
      "Sigur Ros",
      "Albums  1",
      "Second Album",
      "Songs  1",
      "First Song",
    ];
    const renderedTitles = screen
      .getAllByText(
        /^(Artists\s+1|Sigur Ros|Albums\s+1|Second Album|Songs\s+1|First Song)$/,
      )
      .map(textOf);
    expect(renderedTitles).toEqual(rowTitles);
  });

  it("shows a row's first 20, and its heading opens all of them on the row's order", async () => {
    const albums = Array.from({ length: 21 }, (_, index) => ({
      id: 100 + index,
      artistId: 3,
      title: `Album ${index + 1}`,
      identityKey: `release-group:album-${index + 1}`,
      userFavorite: true,
    }));
    answerFavorites({
      albums: [libraryPage("albums", { albums, artists: [TEST_ARTIST] })],
    });
    await openFavorites();

    expect(await screen.findByText("Album 20")).toBeTruthy();
    expect(screen.queryByText("Album 21")).toBeNull();
    expect(screen.getByText("View All")).toBeTruthy();

    await fireEvent.press(heading("Albums")!);

    expect(await screen.findByLabelText("Play Favorite Albums")).toBeTruthy();
    expect(
      favoriteReads()
        .filter((params) => params.kind === "albums")
        .at(-1),
    ).toMatchObject({ sort: "favorited", direction: "asc" });
  });

  it("opens every favorite artist from the Artists heading, on the row's order", async () => {
    await openFavorites();
    await screen.findByText("Sigur Ros");
    await chooseSort("Name Z-A");
    await screen.findByText("Sigur Ros");

    await fireEvent.press(heading("Artists")!);

    expect(
      await screen.findByText("Every favorite artist, by name-desc"),
    ).toBeTruthy();
  });

  it.each(["favorited", "random"])(
    "plays every favorite album from Favorite Albums sorted %s, past the page it shows",
    async (sort) => {
      setBaseUrl("https://music.example");
      setAuthToken("token");
      const firstPage = Array.from({ length: 100 }, (_, index) => ({
        id: 200 + index,
        artistId: 3,
        title: `Album ${index}`,
        identityKey: `release-group:album-${index}`,
        userFavorite: true,
      }));
      answerFavorites({
        albums: [
          libraryPage(
            "albums",
            { albums: firstPage, artists: [TEST_ARTIST] },
            { total: 101 },
          ),
          libraryPage(
            "albums",
            { albums: [SECOND_ALBUM], artists: [TEST_ARTIST] },
            { page: 2, total: 101 },
          ),
        ],
      });
      const answerFavoriteReads = mockGet.getMockImplementation()!;
      // Only the album on the second page has songs.
      mockGet.mockImplementation(
        (url: string, config?: { params?: Params }) => {
          const { albumId, sort: readSort, page } = config?.params ?? {};
          // The server deals each page of Random apart, so a second page read
          // beside the first can repeat one of its albums and skip the last.
          if (readSort === "random" && page === "2") {
            return Promise.resolve(
              libraryPage(
                "albums",
                { albums: [firstPage[0]], artists: [TEST_ARTIST] },
                { page: 2, total: 101 },
              ),
            );
          }
          if (!albumId) return answerFavoriteReads(url, config);
          return Promise.resolve(
            libraryPage("tracks", {
              tracks:
                albumId === "8"
                  ? [
                      {
                        ...song(81, "Opener"),
                        albums: [{ albumId: 8, trackNumber: 1 }],
                        files: [{ id: 81, albumId: 8, available: true }],
                      },
                    ]
                  : [],
              albums: [SECOND_ALBUM],
            }),
          );
        },
      );
      await openFavorites(`/favorite-albums?sort=${sort}`);
      const play = await screen.findByLabelText("Play Favorite Albums");
      // The grid holds the first page until it's scrolled to the end.
      expect(
        favoriteReads()
          .filter((params) => params.kind === "albums")
          .map((params) => params.page),
      ).toEqual(["1"]);

      await fireEvent.press(play);

      await waitFor(() => expect(playQueueFrom).toHaveBeenCalled());
      const [queue, , context] = (playQueueFrom as jest.Mock).mock.calls[0];
      expect(queue.map((item: { title: string }) => item.title)).toEqual([
        "Opener",
      ]);
      expect(context).toMatchObject({ albumTitle: "Favorite Albums" });
    },
  );

  describe("sort", () => {
    const trackTitles = () =>
      screen
        .getAllByText(/ Song$/)
        .map((node) => node.props.children as string);

    it("asks for every section newest favorite first, as the web does", async () => {
      await openFavorites();
      await screen.findByText("First Song");

      const reads = favoriteReads();
      expect(reads.map((params) => params.kind)).toEqual([
        "artists",
        "albums",
        "tracks",
      ]);
      for (const params of reads) {
        expect(params).toMatchObject({
          favorite: "true",
          sort: "favorited",
          direction: "asc",
          source: "all",
          page: "1",
          pageSize: "100",
        });
      }
      // Songs with no file can't play, so only they ask for playable rows.
      expect(reads.map((params) => params.availableOnly)).toEqual([
        undefined,
        undefined,
        "true",
      ]);
      expect(
        headerMenuItems()
          .filter((item) => item.isOn)
          .map((item) => item.title),
      ).toEqual(["Recently Favorited"]);
    });

    it("lists and plays the tracks in the server's order, not by artist", async () => {
      setBaseUrl("https://music.example");
      setAuthToken("token");
      answerFavorites({
        tracks: [
          libraryPage("tracks", {
            tracks: [
              song(31, "Newest Song", "Zed"),
              song(32, "Older Song", "Abba"),
            ],
            albums: [FIRST_ALBUM],
            artists: [TEST_ARTIST],
          }),
        ],
      });
      await openFavorites();
      await screen.findByText("Newest Song");

      expect(trackTitles()).toEqual(["Newest Song", "Older Song"]);

      await fireEvent.press(screen.getByLabelText("Play Favorites"));
      const [queue] = (playQueueFrom as jest.Mock).mock.calls[0];
      expect(queue.map((item: { title: string }) => item.title)).toEqual([
        "Newest Song",
        "Older Song",
      ]);
    });

    it("rereads every section in the sort picked, and marks it chosen", async () => {
      await openFavorites();
      await screen.findByText("First Song");
      mockGet.mockClear();
      answerFavorites({
        tracks: [
          libraryPage("tracks", {
            tracks: [song(32, "Older Song"), song(31, "Newest Song")],
            albums: [FIRST_ALBUM],
            artists: [TEST_ARTIST],
          }),
        ],
      });

      await chooseSort("Name Z-A");

      await screen.findByText("Older Song");
      expect(trackTitles()).toEqual(["Older Song", "Newest Song"]);
      expect(
        favoriteReads().map(({ kind, sort, direction }) => [
          kind,
          sort,
          direction,
        ]),
      ).toEqual([
        ["artists", "name", "desc"],
        ["albums", "name", "desc"],
        ["tracks", "name", "desc"],
      ]);
      expect(
        headerMenuItems()
          .filter((item) => item.isOn)
          .map((item) => item.title),
      ).toEqual(["Name Z-A"]);
    });

    it.each(["Recently Played", "Most Played"])(
      "says so when %s leaves no favorites, since it skips the unplayed",
      async (sortLabel) => {
        await openFavorites();
        await screen.findByText("First Song");
        answerFavorites({
          artists: [libraryPage("artists")],
          albums: [libraryPage("albums")],
          tracks: [libraryPage("tracks")],
        });

        await chooseSort(sortLabel);

        expect(
          await screen.findByText(
            "You haven't played any of your favorites yet",
          ),
        ).toBeTruthy();
      },
    );

    it("reads every page of a long section, so Play covers every favorite", async () => {
      setBaseUrl("https://music.example");
      setAuthToken("token");
      const firstPageSongs = Array.from({ length: 100 }, (_, index) =>
        song(100 + index, `Page One ${index} Song`),
      );
      const related = { albums: [FIRST_ALBUM], artists: [TEST_ARTIST] };
      answerFavorites({
        tracks: [
          libraryPage(
            "tracks",
            { tracks: firstPageSongs, ...related },
            { total: 101 },
          ),
          libraryPage(
            "tracks",
            { tracks: [song(500, "Last Song")], ...related },
            { page: 2, total: 101 },
          ),
        ],
      });
      await openFavorites();
      await screen.findByText("Page One 0 Song");

      expect(
        favoriteReads()
          .filter((params) => params.kind === "tracks")
          .map((params) => params.page),
      ).toEqual(["1", "2"]);
      await fireEvent.press(screen.getByLabelText("Play Favorites"));
      const [queue] = (playQueueFrom as jest.Mock).mock.calls[0];
      expect(queue).toHaveLength(101);
      expect(queue.at(-1).title).toBe("Last Song");
    });
  });

  it("drops the heading of a section with nothing in it", async () => {
    answerFavorites({
      artists: [libraryPage("artists")],
      tracks: [libraryPage("tracks")],
    });
    await openFavorites();

    expect(await screen.findByText("Second Album")).toBeTruthy();
    expect(heading("Albums")).toBeTruthy();
    expect(heading("Artists")).toBeNull();
    expect(heading("Songs")).toBeNull();
  });

  it("shows an empty state when nothing is starred", async () => {
    answerFavorites({
      artists: [libraryPage("artists")],
      albums: [libraryPage("albums")],
      tracks: [libraryPage("tracks")],
    });
    await openFavorites();

    expect(await screen.findByText(/to find them here/)).toBeTruthy();
  });

  it.each([
    ["Sigur Ros", "The artist page"],
    ["Second Album", "The album page"],
  ])("opens %s's page from its row", async (title, page) => {
    await openFavorites();

    await fireEvent.press(await screen.findByText(title));

    expect(await screen.findByText(page)).toBeTruthy();
  });

  it("plays the favorite songs on from a tapped one, each under its own album", async () => {
    setBaseUrl("https://music.example");
    setAuthToken("token");
    answerFavorites({
      tracks: [
        libraryPage("tracks", {
          tracks: [song(31, "Newest Song"), song(32, "Older Song")],
          albums: [FIRST_ALBUM],
          artists: [TEST_ARTIST],
        }),
      ],
    });
    await openFavorites();

    await fireEvent.press(await screen.findByText("Older Song"));

    const [queue, startId, context] = (playQueueFrom as jest.Mock).mock
      .calls[0];
    expect(queue.map((item: { title: string }) => item.title)).toEqual([
      "Newest Song",
      "Older Song",
    ]);
    expect(startId).toBe("32");
    expect(context).toMatchObject({ albumTitle: "Favorites" });
    expect(queue[1]).toMatchObject({
      album: "First Album",
      coverPath: "/api/library/albums/4/cover",
      artistMbid: "test-artist",
    });
  });

  it("plays the favorite songs a search leaves from Play", async () => {
    setBaseUrl("https://music.example");
    setAuthToken("token");
    await openFavorites();
    await screen.findByText("First Song");

    await fireEvent.press(screen.getByLabelText("Play Favorites"));

    const [queue, startId, context] = (playQueueFrom as jest.Mock).mock
      .calls[0];
    expect(queue.map((item: { title: string }) => item.title)).toEqual([
      "First Song",
    ]);
    expect(startId).toBe(queue[0].id);
    expect(context).toMatchObject({ albumTitle: "Favorites" });
  });

  it("keeps a track's favorite action in its three dots, not on the row", async () => {
    await openFavorites();
    await screen.findByText("First Song");

    expect(
      screen.queryByLabelText("Remove First Song from favorites"),
    ).toBeNull();

    await fireEvent.press(screen.getByLabelText("More actions for First Song"));
    await act(async () => {
      fireEvent.press(screen.getByText("Remove from Favorites"));
    });

    expect(mockPost).toHaveBeenCalledWith("/library/favorites", {
      ids: ["song:recording:first-song"],
      starred: false,
    });
  });

  it("offers to remove a song starred elsewhere since the hearts last read the favorites", async () => {
    const client = makeClient();
    // As in the app, where a read stays fresh for five minutes.
    client.setQueryDefaults(libraryKeys.favorites(), {
      staleTime: 5 * 60 * 1000,
    });
    client.setQueryData(libraryKeys.favorites(), {
      artists: [],
      albums: [],
      tracks: [],
      playlistSongIds: [],
    });
    await openFavorites("/favorites", client);

    await fireEvent.press(
      await screen.findByLabelText("More actions for First Song"),
    );

    expect(await screen.findByText("Remove from Favorites")).toBeTruthy();
  });

  it("removes a song from the list before the server answers", async () => {
    let finishPost = (_value: unknown) => {};
    mockPost.mockReturnValue(
      new Promise((resolve) => {
        finishPost = resolve;
      }),
    );
    await openFavorites();

    await removeSong("First Song");

    await waitFor(() => {
      expect(screen.queryByText("First Song")).toBeNull();
    });
    expect(mockPost).toHaveBeenCalledWith("/library/favorites", {
      ids: ["song:recording:first-song"],
      starred: false,
    });

    await act(async () => {
      finishPost({ changedIds: [] });
    });
    expect(Burnt.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Removed from Favorites" }),
    );
  });

  it("rereads once, after the last of two quick removals", async () => {
    const finishPosts: ((value: unknown) => void)[] = [];
    mockPost.mockImplementation(
      () => new Promise((resolve) => finishPosts.push(resolve)),
    );
    answerFavorites({
      tracks: [
        libraryPage("tracks", {
          tracks: [song(30, "First Song"), song(31, "Second Song")],
          albums: [FIRST_ALBUM],
          artists: [TEST_ARTIST],
        }),
      ],
    });
    await openFavorites();
    await removeSong("First Song");
    await removeSong("Second Song");
    await waitFor(() => expect(finishPosts).toHaveLength(2));
    mockGet.mockClear();

    await act(async () => {
      finishPosts[0]({ changedIds: [] });
    });
    expect(mockGet).not.toHaveBeenCalled();

    await act(async () => {
      finishPosts[1]({ changedIds: [] });
    });
    expect(favoriteReads().map((params) => params.kind)).toEqual([
      "artists",
      "albums",
      "tracks",
    ]);
  });

  it("hands the player the artwork a row's cover lookup already found", async () => {
    const client = makeClient();
    client.setQueryData(libraryKeys.albumCover("first-album"), {
      images: [{ image: "https://covers.example/first.jpg", front: true }],
    });
    setBaseUrl("https://music.example");
    setAuthToken("token");
    await openFavorites("/favorites", client);

    await fireEvent.press(await screen.findByText("First Song"));

    const [queue] = (playQueueFrom as jest.Mock).mock.calls[0];
    expect(queue[0].artwork).toBe("https://covers.example/first.jpg");
  });

  it("rereads the Library lists showing only favorites, and leaves the rest", async () => {
    const client = makeClient();
    const view: LibraryAlbumsParams = {
      genre: "",
      query: "",
      sort: "name",
      direction: "asc",
      status: null,
      favorite: false,
    };
    const favoritesView = libraryKeys.albumsAll({ ...view, favorite: true });
    // Rereading every list would reshuffle one sorted at random.
    const wholeView = libraryKeys.albumsAll(view);
    client.setQueryData(favoritesView, { pages: [], pageParams: [] });
    client.setQueryData(wholeView, { pages: [], pageParams: [] });
    await openFavorites("/favorites", client);

    await removeSong("First Song");

    await waitFor(() =>
      expect(client.getQueryState(favoritesView)?.isInvalidated).toBe(true),
    );
    expect(client.getQueryState(wholeView)?.isInvalidated).toBe(false);
  });

  it("puts a row back and says so when the server refuses the removal", async () => {
    mockPost.mockRejectedValue(new ApiError(403, "User account required"));
    await openFavorites();
    await screen.findByText("First Song");
    // The reread after the failure never answers, so only the rollback can
    // bring the row back.
    mockGet.mockReturnValue(new Promise(() => {}));

    await removeSong("First Song");

    await waitFor(() => {
      expect(Burnt.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Couldn't update favorites",
          message: "User account required",
          preset: "error",
        }),
      );
    });
    expect(screen.getByText("First Song")).toBeTruthy();
  });

  it("rereads a cached list on open, because other clients change favorites", async () => {
    const client = new QueryClient({
      defaultOptions: {
        // The app's default, which would otherwise hide a web change for
        // five minutes.
        queries: { retry: false, gcTime: Infinity, staleTime: 5 * 60 * 1000 },
      },
    });
    client.setQueryData(
      libraryKeys.favoriteLists({ sort: "favorited", direction: "asc" }),
      { artists: [], albums: [], tracks: [] },
      { updatedAt: Date.now() - 60 * 1000 },
    );
    await openFavorites("/favorites", client);

    expect(await screen.findByText("Sigur Ros")).toBeTruthy();
  });
});

describe("favorites with no connection", () => {
  const album = {
    id: "8",
    artistId: "3",
    artistName: "Test Artist",
    mbid: "second-album",
    albumName: "Second Album",
    title: "Second Album",
    releaseDate: null,
    monitored: false,
    statistics: { trackCount: 1, sizeOnDisk: 1_000, percentOfTracks: 100 },
  } as Album;

  /** A Favorites row, with the queue's copy the store saves from it. */
  function favorite(id: string, trackName: string) {
    const row = {
      id,
      mbid: `mb-${id}`,
      trackName,
      title: trackName,
      trackNumber: 1,
      hasFile: true,
      size: 1_000,
      quality: "FLAC",
      streamPath: `/library/stream/4/${id}`,
      streamFormat: "flac",
      artistName: "Test Artist",
    } as AlbumTrack;
    const track = {
      id,
      title: trackName,
      artist: "Test Artist",
      album: "First Album",
      artwork: null,
      streamPath: row.streamPath!,
    };
    return { track, row };
  }

  beforeEach(async () => {
    await act(async () => {
      await setSavedLibraryUser(1);
      await setFavoritesSave("songs-and-albums");
      // Newest favorite first, as Favorites reads them to save them.
      await applyFavorites({
        songs: [favorite("31", "Zebra Song"), favorite("30", "First Song")],
        albums: [
          {
            ref: "8",
            route: {
              title: "Second Album",
              artistName: "Test Artist",
              artistMbid: "test-artist",
              albumMbid: "second-album",
              coverUrl: "",
              libraryAlbumId: "8",
              artistId: "3",
            },
            album,
            tracks: [favorite("80", "Album Song").row],
          },
        ],
      });
    });
    mockOffline = true;
  });

  afterEach(async () => {
    mockOffline = false;
    await act(async () => {
      await forgetSavedLibrary();
      await setSavedLibraryUser(null);
    });
    resetFileSystem();
  });

  it("lists the favorites the phone keeps, newest favorite first, without asking the server", async () => {
    await openFavorites();

    expect(await screen.findByText("Second Album")).toBeTruthy();
    const songs = screen
      .getAllByText(/^(Zebra|First) Song$/)
      .map((node) => node.props.children);
    expect(songs).toEqual(["Zebra Song", "First Song"]);
    expect(favoriteReads()).toEqual([]);
  });

  it("sorts on the phone, offering only the sorts it can do", async () => {
    await openFavorites();
    await screen.findByText("Second Album");

    const titles = headerMenuItems().map((item) => item.title);
    expect(titles).toEqual(expect.arrayContaining(["Name A-Z", "Artist A-Z"]));
    expect(titles).not.toContain("Most Played");

    await chooseSort("Name Z-A");
    const songs = screen
      .getAllByText(/^(Zebra|First) Song$/)
      .map((node) => node.props.children);
    expect(songs).toEqual(["Zebra Song", "First Song"]);
    await chooseSort("Name A-Z");
    expect(
      screen
        .getAllByText(/^(Zebra|First) Song$/)
        .map((node) => node.props.children),
    ).toEqual(["First Song", "Zebra Song"]);
  });
});

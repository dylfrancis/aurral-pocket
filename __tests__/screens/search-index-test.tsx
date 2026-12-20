let mockSearchLayout: { id: string; enabled: boolean }[] | null = null;
// Its own suite covers how a clip plays and what happens when it can't load.
jest.mock("@/lib/player/preview-watch", () => ({
  playPreview: jest.fn(() => Promise.resolve()),
  stopPreview: jest.fn(),
}));

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn((key: string) =>
      Promise.resolve(
        mockSearchLayout && key.startsWith("searchLayout:")
          ? JSON.stringify(mockSearchLayout)
          : null,
      ),
    ),
    setItem: jest.fn(() => Promise.resolve()),
    removeItem: jest.fn(() => Promise.resolve()),
  },
}));

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "dark"),
}));

jest.mock("@/hooks/search/use-catalog-search", () => ({
  useCatalogSearch: jest.fn(),
}));

jest.mock("@/hooks/auth/use-has-permission", () => ({
  useHasPermission: () => () => true,
}));

// The real pills are SwiftUI and Compose views.
jest.mock("@/components/ui/PillRow", () => {
  const { Pressable, Text, View } = require("react-native");
  return {
    PillRow: ({ items, selected, onSelect }: any) => (
      <View>
        {items.map((item: any) => (
          <Pressable
            key={item.id}
            accessibilityRole="tab"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: item.id === selected }}
            onPress={() => onSelect(item.id)}
          >
            <Text>{item.label}</Text>
          </Pressable>
        ))}
      </View>
    ),
  };
});

// Catalog songs ask which songs the Library is downloading.
jest.mock("@/lib/api/library", () => ({
  ...jest.requireActual("@/lib/api/library"),
  getActiveLibraryDownloads: jest.fn(() =>
    Promise.resolve({ albums: [], artists: [], tracks: [] }),
  ),
}));

jest.mock("@/hooks/search/use-library-search", () => ({
  useLibrarySearch: jest.fn(() => ({ data: undefined, isLoading: false })),
}));

// Discover's playlists and the saved copies come through their real queries.
jest.mock("@/lib/api/search", () => ({
  ...jest.requireActual("@/lib/api/search"),
  getMadeForYou: jest.fn(),
  getEditorialShelf: jest.fn(),
}));
jest.mock("@/lib/api/flow", () => ({
  ...jest.requireActual("@/lib/api/flow"),
  getFlowStatus: jest.fn(),
}));

jest.mock("@/lib/player/player", () => ({
  playQueueFrom: jest.fn(() => Promise.resolve(true)),
  playItem: jest.fn(() => Promise.resolve()),
  pause: jest.fn(),
  pauseClip: jest.fn(),
  resume: jest.fn(),
  useCurrentTrack: () => null,
  usePlaybackState: () => "stopped",
  usePlayerStatus: () => ({
    currentId: null,
    isPlaying: false,
    isPaused: false,
    isBuffering: false,
    progress: 0,
  }),
}));

const mockUser = { id: 1 };
jest.mock("@/contexts/auth-context", () => ({
  useAuth: () => ({
    serverUrl: "http://server",
    token: "token",
    user: mockUser,
  }),
}));

jest.mock("expo-image", () => {
  const { View } = require("react-native");
  return { Image: (props: object) => <View {...props} /> };
});

// The sheet owns its contents; this stand-in shows which song it opened for.
jest.mock("@/components/library/TrackActionsSheet", () => {
  const { Text } = require("react-native");
  return {
    ...jest.requireActual("@/components/library/TrackActionsSheet"),
    TrackActionsSheet: ({
      target,
    }: {
      target: { item: { id: string } | null; title?: string } | null;
    }) =>
      target ? (
        <Text>
          Actions for {target.title} ({target.item?.id})
        </Text>
      ) : null,
  };
});

jest.mock("@/hooks/search/use-tag-suggestions", () => ({
  useTagSuggestions: jest.fn(() => ({ data: undefined })),
}));

jest.mock("@expo/material-symbols/mic.xml", () => "Mic");

let mockShazamSheet: { onSearchManually: (query: string) => void };
jest.mock("@/components/shazam", () => ({
  ShazamSheet: (props: typeof mockShazamSheet) => {
    mockShazamSheet = props;
    return null;
  },
}));

jest.mock("@/hooks/search/use-library-album-lookup", () => ({
  useLibraryAlbumLookup: jest.fn(() => ({
    statusFor: jest.fn(() => "missing"),
    openAlbum: jest.fn(),
  })),
}));

jest.mock("@/hooks/search/use-library-lookup", () => ({
  useLibraryLookup: jest.fn(() => ({
    isInLibrary: jest.fn(() => false),
    libraryArtists: [],
  })),
}));

const mockPush = jest.fn();
type TextEvent = { nativeEvent: { text: string } };
let mockSearchBar: {
  onChangeText: (e: TextEvent) => void;
  onSearchButtonPress: (e: TextEvent) => void;
};
const mockSearchBarCommands = {
  setText: jest.fn(),
  blur: jest.fn(),
  focus: jest.fn(),
};
// The Search tab's presses, and whether this page was showing for them.
const mockTabPress = new Set<() => void>();
let mockIsFocused = true;
// The Settings button reads its place in the stack, which these mocks lack.
jest.mock("@/hooks/use-is-first-screen", () => ({
  useIsFirstScreen: () => true,
}));

jest.mock("expo-router", () => {
  const React = require("react");
  return {
    useNavigation: jest.fn(() => ({
      setOptions: jest.fn(),
      isFocused: () => mockIsFocused,
      getParent: () => ({
        addListener: (_type: "tabPress", listener: () => void) => {
          mockTabPress.add(listener);
          return () => mockTabPress.delete(listener);
        },
      }),
    })),
    useRouter: jest.fn(() => ({ push: mockPush })),
    Stack: {
      SearchBar: React.forwardRef(function MockSearchBar(
        props: typeof mockSearchBar,
        ref: unknown,
      ) {
        mockSearchBar = props;
        React.useImperativeHandle(ref, () => mockSearchBarCommands);
        return null;
      }),
      Screen: () => null,
      Toolbar: Object.assign(() => null, { Button: () => null }),
    },
  };
});

jest.mock("@shopify/flash-list", () => {
  const { FlatList } = require("react-native");
  return { FlashList: FlatList };
});

jest.mock("react-native-reanimated", () => {
  const React = require("react");
  const { View } = require("react-native");
  const MockAnimatedView = React.forwardRef(function MockAnimatedView(
    props: any,
    ref: any,
  ) {
    return React.createElement(View, { ...props, ref });
  });
  return {
    __esModule: true,
    default: { View: MockAnimatedView },
    useAnimatedStyle: (fn: () => any) => fn(),
    useSharedValue: (val: number) => ({ value: val }),
    withRepeat: (val: any) => val,
    withTiming: (val: any) => val,
    interpolate: () => 0,
  };
});

import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import SearchScreen from "@/app/(app)/(tabs)/(search)/index";
import { setAuthToken, setBaseUrl } from "@/lib/api/client";
import { getFlowStatus } from "@/lib/api/flow";
import { getEditorialShelf, getMadeForYou } from "@/lib/api/search";
import { playQueueFrom } from "@/lib/player/player";
import { playPreview } from "@/lib/player/preview-watch";
import { flowKeys, searchKeys } from "@/lib/query-keys";
import type { FlowStatusSnapshot, SharedPlaylist } from "@/lib/types/flow";
import type {
  CatalogSearchResponse,
  CatalogSong,
  EditorialPlaylistSummary,
  EditorialShelfResponse,
  LibrarySearchResponse,
  MadeForYouResponse,
  LibrarySearchPlaylist,
  LibrarySearchTrack,
} from "@/lib/types/search";
import { useCatalogSearch } from "@/hooks/search/use-catalog-search";
import { useLibrarySearch } from "@/hooks/search/use-library-search";
import { useTagSuggestions } from "@/hooks/search/use-tag-suggestions";
import { useLibraryLookup } from "@/hooks/search/use-library-lookup";

const mockUseCatalogSearch = useCatalogSearch as jest.Mock;
const mockUseTagSuggestions = useTagSuggestions as jest.Mock;
const mockUseLibraryLookup = useLibraryLookup as jest.Mock;
const mockUseLibrarySearch = useLibrarySearch as jest.Mock;
const mockPlayQueueFrom = playQueueFrom as jest.Mock;
const mockPlayPreview = playPreview as jest.Mock;
const mockGetMadeForYou = getMadeForYou as jest.Mock;
const mockGetEditorialShelf = getEditorialShelf as jest.Mock;
const mockGetFlowStatus = getFlowStatus as jest.Mock;

function song(id: string, title: string): LibrarySearchTrack {
  return {
    id,
    title,
    artistName: "Radiohead",
    albumTitle: "OK Computer",
    albumMbid: "rg-ok-computer",
    libraryAlbumId: "12",
    trackMbid: null,
    artistMbid: "radiohead",
    releaseYear: "1997",
    durationMs: 261000,
    streamPath: `/library/stream/12/${id}`,
    coverUrl: "/api/library/albums/12/cover",
  };
}

function catalogSong(
  id: string,
  title: string,
  artistName: string,
  albumTitle: string,
): CatalogSong {
  return {
    id,
    title,
    artistName,
    albumTitle,
    albumMbid: null,
    artistMbid: null,
    coverUrl: null,
    inLibrary: false,
  };
}

function playlist(
  overrides: Partial<LibrarySearchPlaylist>,
): LibrarySearchPlaylist {
  return {
    id: "p1",
    name: "Karma Mix",
    trackCount: null,
    sourceFlowId: null,
    trackMatch: null,
    ...overrides,
  };
}

function mix(id: string, name: string): EditorialPlaylistSummary {
  return {
    provider: "mix",
    id,
    name,
    description: null,
    trackCount: 25,
    artworkUrl: `/api/discover/playlists/mix/${id}/cover?v=1`,
    curator: "Aurral",
  };
}

function deezer(id: string, name: string): EditorialPlaylistSummary {
  return {
    provider: "deezer",
    id,
    name,
    description: null,
    trackCount: 50,
    artworkUrl: null,
    curator: "Deezer",
  };
}

function savedStaticPlaylists(
  staticPlaylists: Pick<
    SharedPlaylist,
    "id" | "ownerUserId" | "importSource" | "sourceName"
  >[],
) {
  mockGetFlowStatus.mockResolvedValue({
    flows: [],
    staticPlaylists,
  } as unknown as FlowStatusSnapshot);
}

const mockRefetchCatalog = jest.fn();

function libraryResults(
  tracks: LibrarySearchTrack[],
  playlists: LibrarySearchPlaylist[] = [],
  more: Partial<Pick<LibrarySearchResponse, "artists" | "albums">> = {},
) {
  mockUseLibrarySearch.mockReturnValue({
    data: { artists: [], albums: [], ...more, tracks, playlists },
    isLoading: false,
    isPlaceholderData: false,
  });
}

function catalogResults(data: Partial<CatalogSearchResponse>) {
  mockUseCatalogSearch.mockReturnValue({
    data: { status: "ok", artists: [], albums: [], ...data },
    isLoading: false,
    isPlaceholderData: false,
    isError: false,
    refetch: mockRefetchCatalog,
  });
}

function catalogAlbum(id: string, title: string) {
  return {
    type: "album" as const,
    id,
    title,
    artistName: "Various Artists",
    artistMbid: "a1",
    releaseDate: "1998-04-20",
    primaryType: "Album",
    secondaryTypes: [],
    coverUrl: null,
  };
}

const songs = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    song(String(index + 1), `Karma ${index + 1}`),
  );

const pill = (label: string) => screen.getByRole("tab", { name: label });

let client: QueryClient;

async function renderSearch() {
  await render(
    <QueryClientProvider client={client}>
      <SearchScreen />
    </QueryClientProvider>,
  );
}

async function typeQuery(text: string) {
  await act(async () => mockSearchBar.onChangeText({ nativeEvent: { text } }));
}

async function pressSearch(text: string) {
  await act(async () =>
    mockSearchBar.onSearchButtonPress({ nativeEvent: { text } }),
  );
}

beforeAll(() => {
  setBaseUrl("http://server");
  setAuthToken("token");
});

afterEach(() => client.clear());

afterAll(() => setAuthToken(null));

beforeEach(() => {
  jest.clearAllMocks();
  // The layout is kept for the session per account, so each test signs in as
  // a new one.
  mockUser.id += 1;
  mockSearchLayout = null;
  mockIsFocused = true;
  // Artist rows read their artwork through the cache, and a default gcTime
  // timer would hold the Jest process open for five minutes after the run.
  client = new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } });
  mockUseLibrarySearch.mockReturnValue({ data: undefined, isLoading: false });
  catalogResults({});
  mockUseTagSuggestions.mockReturnValue({ data: undefined });
  mockGetMadeForYou.mockResolvedValue({ discovery: [], mixes: [] });
  mockGetEditorialShelf.mockResolvedValue({ forYou: [], categories: [] });
  savedStaticPlaylists([]);
  mockUseLibraryLookup.mockReturnValue({
    isInLibrary: jest.fn(() => false),
    libraryArtists: [],
  });
});

describe("SearchScreen", () => {
  it("shows empty state by default", async () => {
    await renderSearch();
    expect(
      screen.getByText("Search for artists, songs, playlists or #tags"),
    ).toBeTruthy();
  });

  it("plays a Library song on its own, and opens its actions from ⋯", async () => {
    libraryResults([song("77", "Karma Police"), song("78", "Lucky")]);
    await renderSearch();
    await typeQuery("karma");

    await fireEvent.press(screen.getByText("Karma Police"));

    expect(mockPlayQueueFrom).toHaveBeenCalledTimes(1);
    const [items, startId, album] = mockPlayQueueFrom.mock.calls[0];
    expect(items).toEqual([
      expect.objectContaining({
        id: "77",
        streamPath: "/library/stream/12/77",
        albumRef: "12",
      }),
    ]);
    expect(startId).toBe("77");
    expect(album).toEqual(
      expect.objectContaining({ albumTitle: "OK Computer", albumRef: "12" }),
    );

    await fireEvent.press(
      screen.getByLabelText("More actions for Karma Police"),
    );
    expect(screen.getByText("Actions for Karma Police (77)")).toBeTruthy();
  });

  it("previews catalog songs after the Library's, leaving out ones the Library has", async () => {
    libraryResults([{ ...song("77", "Creep"), trackMbid: "rec-own" }]);
    catalogResults({
      songs: [
        catalogSong("rec-own", "Creep", "Radiohead", "Pablo Honey"),
        catalogSong("rec-tlc", "Creep", "TLC", "CrazySexyCool"),
        {
          ...catalogSong("rec-marked", "Creep (Acoustic)", "Radiohead", "EP"),
          inLibrary: true,
        },
      ],
    });
    await renderSearch();
    await typeQuery("creep");

    expect(screen.getAllByText(/ · /).map((row) => row.props.children)).toEqual(
      ["Radiohead · OK Computer", "TLC · CrazySexyCool"],
    );
    expect(screen.getAllByText("Preview")).toHaveLength(1);
    expect(screen.queryByText("Creep (Acoustic)")).toBeNull();

    await fireEvent.press(screen.getByText("TLC · CrazySexyCool"));
    expect(mockPlayPreview).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "preview:rec-tlc",
        url: "http://server/api/deezer/preview?artist=TLC&track=Creep&token=token",
      }),
    );
    expect(mockPlayQueueFrom).not.toHaveBeenCalled();

    await fireEvent.press(
      screen.getAllByLabelText("More actions for Creep")[1],
    );
    expect(
      screen.getByText("Actions for Creep (preview:rec-tlc)"),
    ).toBeTruthy();
  });

  it("keeps the results on screen when Search is pressed, with more rows and pills", async () => {
    libraryResults(songs(6));
    await renderSearch();
    await typeQuery("karma");
    expect(screen.queryByText("Karma 4")).toBeNull();

    await pressSearch("karma");

    expect(mockPush).not.toHaveBeenCalled();
    expect(mockSearchBarCommands.blur).toHaveBeenCalled();
    expect(pill("All").props.accessibilityState.selected).toBe(true);
    expect(screen.getByText("Karma 5")).toBeTruthy();
    expect(screen.queryByText("Karma 6")).toBeNull();
  });

  it("opens a section's whole list in place from See all", async () => {
    libraryResults(songs(4));
    await renderSearch();
    await typeQuery("karma");

    await fireEvent.press(screen.getByText("See all songs"));

    expect(mockPush).not.toHaveBeenCalled();
    expect(pill("Songs").props.accessibilityState.selected).toBe(true);
    expect(screen.getByText("Karma 4")).toBeTruthy();
  });

  it("lists a Library match once, ahead of the catalog's", async () => {
    libraryResults([], [], {
      artists: [
        {
          id: "a1",
          libraryId: "5",
          hasMbid: true,
          name: "Massive Attack",
          image: null,
        },
      ],
      albums: [
        {
          id: "rg-mezzanine",
          libraryId: "12",
          title: "Mezzanine",
          artistName: "Various Artists",
          artistMbid: "a1",
          releaseDate: "1998-04-20",
          coverUrl: null,
        },
      ],
    });
    catalogResults({
      artists: [
        { id: "a2", name: "Massive Attack Tribute" },
        { id: "a1", name: "Massive Attack" },
      ],
      albums: [
        catalogAlbum("rg-blue-lines", "Blue Lines"),
        catalogAlbum("rg-mezzanine", "Mezzanine"),
      ],
    });
    await renderSearch();
    await typeQuery("massive");

    expect(
      screen
        .getAllByText(/^Massive Attack( Tribute)?$/)
        .map((node) => node.props.children),
    ).toEqual(["Massive Attack", "Massive Attack Tribute"]);
    expect(
      screen
        .getAllByText(/^(Mezzanine|Blue Lines)$/)
        .map((node) => node.props.children),
    ).toEqual(["Mezzanine", "Blue Lines"]);
  });

  it("shows Library artists and albums when the catalog doesn't answer", async () => {
    libraryResults([], [], {
      artists: [
        {
          id: "a1",
          libraryId: "5",
          hasMbid: true,
          name: "Massive Attack",
          image: null,
        },
      ],
    });
    catalogResults({ status: "unavailable" });
    await renderSearch();
    await typeQuery("massive");

    expect(screen.getByText("Massive Attack")).toBeTruthy();
    expect(
      screen.getByText(
        "The catalog didn\u2019t answer, so only your Library shows.",
      ),
    ).toBeTruthy();

    await fireEvent.press(screen.getByText("Try Again"));
    expect(mockRefetchCatalog).toHaveBeenCalled();
  });

  it("says the catalog didn't answer instead of finding nothing", async () => {
    libraryResults([]);
    catalogResults({ status: "unavailable" });
    await renderSearch();
    await typeQuery("massive");

    expect(screen.queryByText(/^No results for/)).toBeNull();
    expect(
      screen.getByText(
        "The catalog didn\u2019t answer, and nothing in your Library matches \u201Cmassive\u201D",
      ),
    ).toBeTruthy();
  });

  it("fills the bar and lists artists for a search by hand from Shazam", async () => {
    await renderSearch();

    await act(async () => mockShazamSheet.onSearchManually("Massive Attack"));

    expect(mockSearchBarCommands.setText).toHaveBeenCalledWith(
      "Massive Attack",
    );
    expect(pill("Artists").props.accessibilityState.selected).toBe(true);
  });

  it("puts the cursor in the bar when Search is tapped again, not when it opens", async () => {
    await renderSearch();
    const pressSearchTab = () => mockTabPress.forEach((listener) => listener());

    mockIsFocused = false;
    pressSearchTab();
    expect(mockSearchBarCommands.focus).not.toHaveBeenCalled();

    mockIsFocused = true;
    pressSearchTab();
    expect(mockSearchBarCommands.focus).toHaveBeenCalledTimes(1);
  });

  describe("with a layout from Settings", () => {
    const TAGS_AND_ARTISTS_OFF = [
      { id: "songs", enabled: true },
      { id: "albums", enabled: true },
      { id: "playlists", enabled: true },
      { id: "artists", enabled: false },
      { id: "tags", enabled: false },
    ];

    it("shows the sections that are on and every pill, in its order", async () => {
      mockSearchLayout = TAGS_AND_ARTISTS_OFF;
      libraryResults([song("77", "Karma Police")], [playlist({})]);
      catalogResults({
        artists: [{ id: "a1", name: "Karma", disambiguation: null }],
        albums: [catalogAlbum("rg-1", "Karma Album")],
      });
      mockUseTagSuggestions.mockReturnValue({ data: ["karma"] });
      await renderSearch();
      await typeQuery("karma");

      const headings = () =>
        screen.getAllByRole("header").map((heading) => heading.props.children);
      expect(headings()).toEqual(["Songs", "Albums", "Playlists"]);

      await pressSearch("karma");
      expect(headings()).toEqual(["Songs", "Albums", "Playlists"]);
      expect(
        screen.getAllByRole("tab").map((tab) => tab.props.accessibilityLabel),
      ).toEqual(["All", "Songs", "Albums", "Playlists", "Artists"]);
    });

    it("finds nothing when only a section that's off matches", async () => {
      mockSearchLayout = TAGS_AND_ARTISTS_OFF;
      catalogResults({
        artists: [{ id: "a1", name: "Karma", disambiguation: null }],
      });
      mockUseTagSuggestions.mockReturnValue({ data: ["karma"] });
      await renderSearch();
      await typeQuery("karma");

      expect(screen.getByText("No results for “karma”")).toBeTruthy();
    });

    it("lists a section that's off from its pill, with the catalog notice", async () => {
      mockSearchLayout = TAGS_AND_ARTISTS_OFF;
      libraryResults([], [], {
        artists: [
          {
            id: "a1",
            libraryId: "1",
            name: "Karma",
            hasMbid: true,
            image: null,
          },
        ],
      });
      catalogResults({ status: "unavailable" });
      await renderSearch();
      await typeQuery("karma");
      await pressSearch("karma");
      expect(screen.queryByText("Karma")).toBeNull();

      await fireEvent.press(pill("Artists"));

      expect(screen.getByText("Karma")).toBeTruthy();
      expect(
        screen.getByText(
          "The catalog didn’t answer, so only your Library shows.",
        ),
      ).toBeTruthy();
    });

    it("leaves out the catalog notice when no section on uses the catalog", async () => {
      mockSearchLayout = TAGS_AND_ARTISTS_OFF.map(({ id }) => ({
        id,
        enabled: id === "playlists",
      }));
      libraryResults([], [playlist({})]);
      catalogResults({ status: "unavailable" });
      await renderSearch();
      await typeQuery("karma");

      expect(screen.getByText("Karma Mix")).toBeTruthy();
      expect(screen.queryByText(/^The catalog didn’t answer/)).toBeNull();
    });
  });

  it("opens a matching flow and playlist on their own pages", async () => {
    libraryResults(
      [],
      [
        playlist({ id: "f1", name: "Karma Mix", sourceFlowId: "f1" }),
        playlist({
          id: "p2",
          name: "Road Trip",
          trackCount: 24,
          trackMatch: { title: "Karma Police", count: 3 },
        }),
      ],
    );
    await renderSearch();
    await typeQuery("karma");

    expect(screen.getByText("Playlist · 24 tracks")).toBeTruthy();
    expect(screen.getByText("Has Karma Police and 2 more")).toBeTruthy();

    await fireEvent.press(screen.getByText("Karma Mix"));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/flow/[id]",
      params: { id: "f1" },
    });

    await fireEvent.press(screen.getByText("Road Trip"));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/playlist/[id]",
      params: { id: "p2" },
    });
  });

  it("lists Discover's matching playlists after your own, saying where each is from, and opens one in Search", async () => {
    mockGetMadeForYou.mockResolvedValue({
      discovery: [],
      mixes: [mix("daily-1", "Daily Mix 1"), mix("deep", "Deep Cuts")],
    });
    mockGetEditorialShelf.mockResolvedValue({
      forYou: [deezer("11", "Daily Hits")],
      categories: [
        {
          id: "mood-chill",
          name: "Chill",
          group: "mood",
          playlists: [deezer("11", "Daily Hits"), deezer("12", "Lo-Fi Beats")],
        },
      ],
    });
    libraryResults([], [playlist({ id: "p2", name: "Daily Commute" })]);
    await renderSearch();
    await typeQuery("daily");

    await screen.findByText("Daily Hits");
    expect(
      screen.getAllByText(/^Daily /).map((node) => node.props.children),
    ).toEqual(["Daily Commute", "Daily Mix 1", "Daily Hits"]);
    expect(screen.getByText("Made for You · 25 tracks")).toBeTruthy();
    expect(screen.getByText("Deezer · 50 tracks")).toBeTruthy();
    expect(screen.queryByText("Deep Cuts")).toBeNull();

    await fireEvent.press(screen.getByText("Daily Mix 1"));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: "/editorial/[provider]/[id]",
      params: {
        provider: "mix",
        id: "daily-1",
        name: "Daily Mix 1",
        artworkUrl: "/api/discover/playlists/mix/daily-1/cover?v=1",
        trackCount: "25",
      },
    });
  });

  it("shows Playlists loading, not a blank page, while only Deezer is left to answer", async () => {
    let answer!: (shelf: EditorialShelfResponse) => void;
    mockGetEditorialShelf.mockReturnValue(
      new Promise<EditorialShelfResponse>((resolve) => {
        answer = resolve;
      }),
    );
    libraryResults([], []);
    await renderSearch();
    await typeQuery("zzqx");

    await waitFor(() =>
      expect(
        screen.getAllByRole("header").map((heading) => heading.props.children),
      ).toEqual(["Playlists"]),
    );
    expect(screen.queryByText("No results for “zzqx”")).toBeNull();

    await act(async () => answer({ forYou: [], categories: [] }));
    expect(await screen.findByText("No results for “zzqx”")).toBeTruthy();
  });

  it("asks for your playlists again when one is saved, so its copy can take a Discover row's place", async () => {
    libraryResults([], []);
    await renderSearch();
    await typeQuery("daily");
    await waitFor(() =>
      expect(client.getQueryData(flowKeys.status())).toBeDefined(),
    );
    const invalidate = jest.spyOn(client, "invalidateQueries");

    await act(async () =>
      client.setQueryData(flowKeys.status(), {
        flows: [],
        staticPlaylists: [{ id: "p9", name: "Daily Mix 1" }],
      }),
    );

    expect(invalidate).toHaveBeenCalledWith({
      queryKey: searchKeys.librarySearchAll(),
    });
  });

  it("waits for Made for You before saying no playlist matches", async () => {
    let answer!: (response: MadeForYouResponse) => void;
    mockGetMadeForYou.mockReturnValue(
      new Promise<MadeForYouResponse>((resolve) => {
        answer = resolve;
      }),
    );
    libraryResults([], []);
    await renderSearch();
    await typeQuery("daily");
    await pressSearch("daily");
    await fireEvent.press(pill("Playlists"));

    expect(screen.queryByText("No playlists match “daily”")).toBeNull();

    await act(async () =>
      answer({
        discovery: [],
        mixes: [mix("daily-1", "Daily Mix 1")],
        canBridge: false,
      }),
    );
    expect(await screen.findByText("Daily Mix 1")).toBeTruthy();
  });

  it("shows a saved Made for You once, as your copy", async () => {
    mockGetMadeForYou.mockResolvedValue({
      discovery: [],
      mixes: [mix("daily-1", "Daily Mix 1"), mix("daily-2", "Daily Mix 2")],
    });
    savedStaticPlaylists([
      {
        id: "p9",
        ownerUserId: mockUser.id,
        sourceName: "Aurral",
        importSource: {
          provider: "aurral-mix",
          externalId: "daily-1",
          syncEnabled: true,
          syncIntervalHours: 24,
          keepRemovedTracks: false,
        },
      },
    ]);
    libraryResults(
      [],
      [playlist({ id: "p9", name: "Daily Mix 1", trackCount: 25 })],
    );
    await renderSearch();
    await typeQuery("daily");

    await screen.findByText("Daily Mix 2");
    expect(screen.getAllByText("Daily Mix 1")).toHaveLength(1);
    expect(screen.getByText("Playlist · 25 tracks · from Aurral")).toBeTruthy();
  });
});

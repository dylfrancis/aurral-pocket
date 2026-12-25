jest.mock("@/lib/api/library", () => ({
  addLibraryAlbum: jest.fn(),
  getLibraryArtistId: jest.fn(() => Promise.resolve(null)),
  getAlbumEditions: jest.fn(() =>
    Promise.resolve({ editions: [], library: null }),
  ),
  getReleaseGroupTracks: jest.fn(() => Promise.resolve([])),
  getReleaseGroupPreviews: jest.fn(() => Promise.resolve({})),
  getAlbumCover: jest.fn(() => Promise.resolve({ images: [] })),
  requestAlbumFromSearch: jest.fn(),
  lookupLibraryAlbums: jest.fn(() => Promise.resolve({})),
  getActiveLibraryDownloads: jest.fn(() =>
    Promise.resolve({ albums: [], artists: [], tracks: [] }),
  ),
  requestTrackDownload: jest.fn(),
}));

jest.mock("burnt", () => ({ toast: jest.fn() }));

jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(),
  notificationAsync: jest.fn(),
  ImpactFeedbackStyle: { Medium: "medium" },
  NotificationFeedbackType: { Success: "success", Error: "error" },
}));

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "dark"),
}));

jest.mock("@/hooks/auth/use-has-permission", () => ({
  useHasPermission: () => () => true,
}));

const mockStartQueue = jest.fn();
jest.mock("@/hooks/player/use-start-queue", () => ({
  useStartQueue: () => mockStartQueue,
}));

let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => mockParams,
  useRouter: () => ({ push: jest.fn() }),
  Stack: { Screen: () => null },
}));

jest.mock("expo-router/react-navigation", () => ({
  useHeaderHeight: () => 0,
}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock("react-native-reanimated", () => {
  const React = require("react");
  const { ScrollView } = require("react-native");
  return {
    __esModule: true,
    default: {
      ScrollView: React.forwardRef(function MockScrollView(
        props: any,
        ref: any,
      ) {
        return React.createElement(ScrollView, { ...props, ref });
      }),
    },
    useSharedValue: (value: number) => ({ value }),
    useAnimatedScrollHandler: () => () => {},
  };
});

jest.mock("@/components/detail/ScrollHeaderTitle", () => ({
  ScrollHeaderTitle: () => null,
}));

jest.mock("@/components/library/CoverArtImage", () => ({
  CoverArtImage: () => null,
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

import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as Burnt from "burnt";
import { ReleaseDetailScreen } from "@/components/library/ReleaseDetailScreen";
import { setAuthToken, setBaseUrl } from "@/lib/api/client";
import { forgetPreviewSources } from "@/lib/player/preview-sources";
import { libraryKeys } from "@/lib/query-keys";
import {
  addLibraryAlbum,
  getAlbumCover,
  getAlbumEditions,
  getReleaseGroupPreviews,
  getReleaseGroupTracks,
  lookupLibraryAlbums,
  requestAlbumFromSearch,
  requestTrackDownload,
} from "@/lib/api/library";

const mockAddLibraryAlbum = addLibraryAlbum as jest.Mock;
const mockGetAlbumEditions = getAlbumEditions as jest.Mock;
const mockGetReleaseGroupTracks = getReleaseGroupTracks as jest.Mock;
const mockGetReleaseGroupPreviews = getReleaseGroupPreviews as jest.Mock;
const mockGetAlbumCover = getAlbumCover as jest.Mock;
const mockRequestAlbumFromSearch = requestAlbumFromSearch as jest.Mock;
const mockLookupLibraryAlbums = lookupLibraryAlbums as jest.Mock;
const mockRequestTrackDownload = requestTrackDownload as jest.Mock;
const mockToast = Burnt.toast as jest.Mock;

let client: QueryClient;

beforeEach(() => {
  jest.clearAllMocks();
  // Infinity schedules no gc timer, which would hold Jest open.
  client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false, gcTime: 0 },
    },
  });
});

afterEach(() => {
  client.clear();
});

describe("ReleaseDetailScreen", () => {
  it("says when an unreleased album will download once it is requested", async () => {
    mockParams = {
      mbid: "rg-9",
      title: "Kid B",
      artistName: "Radiohead",
      artistMbid: "artist-mb",
      artistId: "7",
      releaseDate: "2027-03-05",
    };
    mockAddLibraryAlbum.mockResolvedValue({
      albumStatus: { status: "unreleased", releaseDate: "2027-03-05" },
    });
    await render(
      <QueryClientProvider client={client}>
        <ReleaseDetailScreen />
      </QueryClientProvider>,
    );

    await fireEvent.press(screen.getByText("Add Album"));

    expect(mockAddLibraryAlbum).toHaveBeenCalledWith("7", "rg-9", "Kid B");
    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Downloads Mar 5, 2027" }),
    );
  });
  it("heads each disc of a multi-disc album with MusicBrainz's title", async () => {
    mockParams = { mbid: "rg-9", title: "Mellon Collie", artistName: "SP" };
    mockGetReleaseGroupTracks.mockResolvedValue(
      [
        ["Tonight, Tonight", 1, "Dawn to Dusk"],
        ["Jellybelly", 1, "Dawn to Dusk"],
        ["Bodies", 2, null],
      ].map(([title, discNumber, discTitle], index) => ({
        id: `rec-${index}`,
        title,
        trackNumber: index + 1,
        discNumber,
        discTitle,
        length: null,
      })),
    );
    await render(
      <QueryClientProvider client={client}>
        <ReleaseDetailScreen />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Disc 1 · Dawn to Dusk")).toBeTruthy();
    expect(screen.getByText("Disc 2")).toBeTruthy();
  });

  it("marks the album's popular tracks", async () => {
    mockParams = {
      mbid: "rg-9",
      title: "OK Computer",
      artistName: "Radiohead",
    };
    mockGetReleaseGroupTracks.mockResolvedValue(
      (
        [
          ["Airbag", false],
          ["Paranoid Android", true],
        ] as const
      ).map(([title, popular], index) => ({
        id: `rec-${index}`,
        title,
        trackNumber: index + 1,
        discNumber: 1,
        length: null,
        popular,
      })),
    );
    await render(
      <QueryClientProvider client={client}>
        <ReleaseDetailScreen />
      </QueryClientProvider>,
    );

    const [flame, ...others] = await screen.findAllByLabelText(
      "Popular on this album",
    );
    expect(others).toHaveLength(0);
    const titleLine = screen.getByText("Paranoid Android").parent!.parent!;
    expect(within(titleLine).getByLabelText("Popular on this album")).toBe(
      flame,
    );
  });

  it("lists a picked edition's tracks and requests that edition", async () => {
    // The artist is in the Library, which would otherwise add the album
    // without naming an edition.
    mockParams = {
      mbid: "rg-9",
      title: "Kid A",
      artistName: "Radiohead",
      artistMbid: "artist-mb",
      artistId: "7",
    };
    mockGetAlbumEditions.mockResolvedValue({
      editions: [
        { id: "rel-std", name: "Standard", date: "2000-10-02", trackCount: 10 },
        { id: "rel-mn", name: "Mnesia", date: "2021-11-05", trackCount: 34 },
      ],
      library: null,
    });
    mockRequestAlbumFromSearch.mockResolvedValue({ createdArtist: false });
    await render(
      <QueryClientProvider client={client}>
        <ReleaseDetailScreen />
      </QueryClientProvider>,
    );

    await fireEvent.press(await screen.findByLabelText("Mnesia"));
    await fireEvent.press(screen.getByText("Add Album"));

    expect(mockGetReleaseGroupTracks).toHaveBeenCalledWith("rg-9", "rel-mn");
    expect(mockRequestAlbumFromSearch).toHaveBeenCalledWith({
      albumMbid: "rg-9",
      albumName: "Kid A",
      artistMbid: "artist-mb",
      artistName: "Radiohead",
      releaseMbid: "rel-mn",
    });
    expect(mockAddLibraryAlbum).not.toHaveBeenCalled();
  });

  it("offers to add each song the Library lacks, from the release it lists", async () => {
    mockParams = {
      mbid: "rg-ok",
      title: "OK Computer",
      artistName: "Radiohead",
      artistMbid: "artist-mb",
      releaseDate: "1997-05-21",
    };
    mockGetReleaseGroupTracks.mockResolvedValue(
      ["Airbag", "Paranoid Android"].map((title, index) => ({
        id: `rec-${index}`,
        title,
        trackNumber: index + 1,
        discNumber: 1,
        releaseMbid: "rel-ok",
        length: 284000,
        popular: false,
      })),
    );
    // Airbag was added on its own.
    mockLookupLibraryAlbums.mockResolvedValue({
      "rg-ok": {
        libraryAlbumId: "41",
        libraryArtistId: "7",
        status: "partial",
        ownedTrackMbids: ["rec-0"],
      },
    });
    mockRequestTrackDownload.mockResolvedValue({ success: true, queued: true });
    await render(
      <QueryClientProvider client={client}>
        <ReleaseDetailScreen />
      </QueryClientProvider>,
    );

    const add = await screen.findByLabelText("Add Paranoid Android to Library");
    await waitFor(() =>
      expect(screen.queryByLabelText("Add Airbag to Library")).toBeNull(),
    );
    await fireEvent.press(add);

    expect(mockRequestTrackDownload).toHaveBeenCalledWith({
      artistName: "Radiohead",
      trackName: "Paranoid Android",
      albumName: "OK Computer",
      artistMbid: "artist-mb",
      albumMbid: "rg-ok",
      releaseMbid: "rel-ok",
      trackMbid: "rec-1",
      releaseYear: 1997,
      durationMs: 284000,
      trackNumber: 2,
      discNumber: 1,
    });
  });

  describe("playing", () => {
    const TRACKS = ["Airbag", "Paranoid Android"].map((title, index) => ({
      id: `rec-${index}`,
      title,
      trackNumber: index + 1,
      discNumber: 1,
      length: 284000,
      popular: false,
    }));

    beforeEach(() => {
      setBaseUrl("http://server");
      setAuthToken("session-token");
      mockParams = {
        mbid: "rg-ok",
        title: "OK Computer",
        artistName: "Radiohead",
        artistMbid: "artist-mb",
      };
      mockGetReleaseGroupTracks.mockResolvedValue(TRACKS);
    });

    afterEach(() => {
      setAuthToken(null);
      setBaseUrl("");
      forgetPreviewSources();
    });

    async function renderPage() {
      await render(
        <QueryClientProvider client={client}>
          <ReleaseDetailScreen />
        </QueryClientProvider>,
      );
      await screen.findByLabelText("Paranoid Android, preview");
    }

    it("queues the whole album from the row tapped, clip or not, with its cover", async () => {
      mockGetReleaseGroupPreviews.mockResolvedValue({
        "rec-0": { preview_url: "/clips/rec-0" },
      });
      mockGetAlbumCover.mockResolvedValue({
        images: [{ front: true, image: "https://covers.example/ok.jpg" }],
      });
      await renderPage();
      await waitFor(() =>
        expect(
          client.getQueryData(libraryKeys.albumCover("rg-ok")),
        ).toBeTruthy(),
      );

      await fireEvent.press(screen.getByLabelText("Paranoid Android, preview"));

      const [items, context, options] = mockStartQueue.mock.calls[0];
      expect(items).toEqual([
        expect.objectContaining({
          id: "rec-0",
          title: "Airbag",
          artist: "Radiohead",
          album: "OK Computer",
          artwork: "https://covers.example/ok.jpg",
          duration: 284,
          trackMbid: "rec-0",
          albumMbid: "rg-ok",
          isPreview: true,
          clipPath: "/clips/rec-0",
        }),
        expect.objectContaining({ id: "rec-1", isPreview: true }),
      ]);
      expect(context).toMatchObject({
        albumTitle: "OK Computer",
        artistName: "Radiohead",
        albumMbid: "rg-ok",
      });
      expect(options).toEqual({ startId: "rec-1" });
    });

    it.each([
      { button: "Play OK Computer", shuffled: false },
      { button: "Shuffle OK Computer", shuffled: true },
    ])("$button queues the whole album", async ({ button, shuffled }) => {
      await renderPage();

      await fireEvent.press(screen.getByLabelText(button));

      const [items, , options] = mockStartQueue.mock.calls[0];
      expect(items.map(({ id }: { id: string }) => id)).toEqual([
        "rec-0",
        "rec-1",
      ]);
      expect(options).toEqual({ shuffled });
    });

    it("plays a compilation's song under its own artist", async () => {
      mockParams = {
        mbid: "rg-va",
        title: "Trip Hop Classics",
        artistName: "Various Artists",
      };
      mockGetReleaseGroupTracks.mockResolvedValue([
        {
          ...TRACKS[0],
          title: "Glory Box",
          credits: [{ name: "Portishead", mbid: "ph", joinPhrase: "" }],
        },
      ]);
      await render(
        <QueryClientProvider client={client}>
          <ReleaseDetailScreen />
        </QueryClientProvider>,
      );

      await fireEvent.press(await screen.findByLabelText("Glory Box, preview"));

      expect(mockStartQueue.mock.calls[0][0]).toEqual([
        expect.objectContaining({
          artist: "Portishead",
          album: "Trip Hop Classics",
        }),
      ]);
    });

    it("tags every song but one the Library has", async () => {
      mockLookupLibraryAlbums.mockResolvedValue({
        "rg-ok": {
          libraryAlbumId: "41",
          libraryArtistId: "7",
          status: "partial",
          ownedTrackMbids: ["rec-0"],
        },
      });
      await renderPage();

      await waitFor(() =>
        expect(screen.getAllByText("Preview")).toHaveLength(1),
      );
    });
  });

  it("says when the tracks can't load, and lists them once a retry works", async () => {
    mockParams = {
      mbid: "rg-ok",
      title: "OK Computer",
      artistName: "Radiohead",
    };
    mockGetReleaseGroupTracks.mockRejectedValueOnce(new Error("Timed out"));
    await render(
      <QueryClientProvider client={client}>
        <ReleaseDetailScreen />
      </QueryClientProvider>,
    );

    expect(
      await screen.findByText("Couldn't load this album's tracks"),
    ).toBeTruthy();
    expect(screen.queryByText("No tracks available")).toBeNull();

    mockGetReleaseGroupTracks.mockResolvedValueOnce([
      {
        id: "rec-0",
        title: "Airbag",
        trackNumber: 1,
        discNumber: 1,
        length: null,
        popular: false,
      },
    ]);
    await fireEvent.press(screen.getByText("Try Again"));

    expect(await screen.findByText("Airbag")).toBeTruthy();
  });
});

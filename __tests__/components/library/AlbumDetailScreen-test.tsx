jest.mock("@/lib/api/activity", () => ({
  getActivityPage: jest.fn(),
}));

jest.mock("@/lib/api/library", () => ({
  cancelAurralAlbum: jest.fn(() => Promise.resolve({ cancelledJobIds: [] })),
  deleteAurralAlbum: jest.fn(() => Promise.resolve({})),
  deleteLibraryTrack: jest.fn(() => Promise.resolve({ success: true })),
  researchAurralAlbum: jest.fn(() => Promise.resolve(null)),
  getAlbumDownloadStatus: jest.fn(),
  updateLibraryFavorites: jest.fn(() => Promise.resolve({})),
  favoriteEntityId: jest.requireActual("@/lib/api/library").favoriteEntityId,
  getAlbumEditions: jest.fn(() =>
    Promise.resolve({ editions: [], library: null }),
  ),
  getReleaseGroupTracks: jest.fn(() => Promise.resolve([])),
  getReleaseGroupPreviews: jest.fn(() => Promise.resolve({})),
  setAlbumEdition: jest.fn(() => Promise.resolve()),
  getActiveLibraryDownloads: jest.fn(() =>
    Promise.resolve({ albums: [], artists: [], tracks: [] }),
  ),
  requestTrackDownload: jest.fn(() =>
    Promise.resolve({ success: true, queued: true }),
  ),
}));

jest.mock("@/lib/api/plugins", () => ({
  getPluginActions: jest.fn(),
  getAlbumGroups: jest.fn(),
  runPluginAction: jest.fn(),
}));

const mockHasPermission = jest.fn((_permission: string) => true);
jest.mock("@/hooks/auth/use-has-permission", () => ({
  useHasPermission: () => mockHasPermission,
}));

jest.mock("@/hooks/library/use-library-albums", () => ({
  useLibraryAlbum: jest.fn(),
}));

jest.mock("@/hooks/library/use-library-tracks", () => ({
  useLibraryTracks: jest.fn(() => ({ data: [], isLoading: false })),
}));

jest.mock("@/hooks/library/use-cover-art-url", () => ({
  ...jest.requireActual("@/hooks/library/use-cover-art-url"),
  useCoverArtUrl: jest.fn(() => ({ url: null, isLoading: false })),
}));

const mockStartQueue = jest.fn();
jest.mock("@/hooks/player/use-start-queue", () => ({
  useStartQueue: () => mockStartQueue,
}));

const mockPlayItemsNext = jest.fn();
jest.mock("@/hooks/library/use-queue-actions", () => ({
  useQueueActions: jest.fn(() => ({
    playItemsNext: (...args: unknown[]) => mockPlayItemsNext(...args),
    addItemsToQueue: jest.fn(),
    queueSong: jest.fn(),
  })),
}));

const mockStartRadio = jest.fn();
jest.mock("@/hooks/player/use-start-radio", () => ({
  useStartRadio: () => mockStartRadio,
}));

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "dark"),
}));

jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(),
  notificationAsync: jest.fn(),
  selectionAsync: jest.fn(),
  ImpactFeedbackStyle: { Medium: "medium" },
  NotificationFeedbackType: { Warning: "warning" },
}));

let mockParams: Record<string, string> = {};
const mockPush = jest.fn();
const mockBack = jest.fn();
jest.mock("expo-router", () => {
  const React = require("react");
  const { Pressable, Text } = require("react-native");
  // The native menu renders nothing under Jest, so each action renders as a
  // pressable labelled by its title, and a hidden action renders nothing. A
  // checkable action reads as selected while it's on.
  const { isMenuActionOn } = require("@/test-support/menu-action");
  const MenuAction = ({ children, hidden, isOn, icon, onPress }: any) =>
    hidden
      ? null
      : React.createElement(
          Pressable,
          {
            onPress,
            accessibilityLabel:
              typeof children === "string" ? children : undefined,
            accessibilityState: { selected: isMenuActionOn({ isOn, icon }) },
          },
          React.createElement(Text, null, children),
        );
  const Passthrough = ({ children }: any) =>
    React.createElement(React.Fragment, null, children);
  // A toolbar button renders as a pressable named by its label.
  const Button = ({ accessibilityLabel, disabled, onPress }: any) =>
    React.createElement(Pressable, {
      accessibilityRole: "button",
      accessibilityLabel,
      accessibilityState: { disabled: !!disabled },
      onPress: disabled ? undefined : onPress,
    });
  const Toolbar = Object.assign(Passthrough, {
    Button,
    Menu: Passthrough,
    MenuAction,
  });
  return {
    useLocalSearchParams: () => mockParams,
    useNavigation: () => ({ setOptions: jest.fn() }),
    useRouter: () => ({ back: mockBack, push: mockPush }),
    Stack: { Screen: () => null, Toolbar },
  };
});

let mockFocused = true;
jest.mock("expo-router/react-navigation", () => ({
  useHeaderHeight: () => 0,
  useIsFocused: () => mockFocused,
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
  CoverArtImage: jest.fn(() => null),
}));

jest.mock("@/components/player/CoverTintBackdrop", () => ({
  CoverTintBackdrop: () => null,
}));

let mockCanAddToPlaylist = false;
const mockOpenAddToPlaylist = jest.fn();
jest.mock("@/components/flow/AddToPlaylistSheet", () => ({
  AddToPlaylistSheet: () => null,
  useAddToPlaylist: () => ({
    canAddToPlaylist: mockCanAddToPlaylist,
    track: null,
    open: mockOpenAddToPlaylist,
    close: jest.fn(),
  }),
}));

import { Alert, StyleSheet } from "react-native";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as Burnt from "burnt";
import { AlbumDetailScreen } from "@/components/library/AlbumDetailScreen";
import { CoverArtImage } from "@/components/library/CoverArtImage";
import { PLAYER_FOREGROUND } from "@/components/player/player-colors";
import { useLibraryAlbum } from "@/hooks/library/use-library-albums";
import { useLibraryTracks } from "@/hooks/library/use-library-tracks";
import { getActivityPage } from "@/lib/api/activity";
import {
  cancelAurralAlbum,
  deleteAurralAlbum,
  deleteLibraryTrack,
  getAlbumDownloadStatus,
  getAlbumEditions,
  getReleaseGroupPreviews,
  getReleaseGroupTracks,
  requestTrackDownload,
  researchAurralAlbum,
  setAlbumEdition,
  updateLibraryFavorites,
} from "@/lib/api/library";
import {
  getAlbumGroups,
  getPluginActions,
  runPluginAction,
} from "@/lib/api/plugins";
import { resetAlbumGroupsViewForTests } from "@/hooks/plugins/use-album-groups";
import type { AlbumGroups } from "@/lib/types/plugins";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { albumRouteParams } from "@/lib/library-read";
import { ApiError, setAuthToken, setBaseUrl } from "@/lib/api/client";
import {
  forgetSavedLibrary,
  setSavedLibraryUser,
} from "@/lib/offline/saved-library";
import { downloads, fakeFileExists } from "@/test-support/expo-file-system";
import { activityKeys, libraryKeys } from "@/lib/query-keys";
import type { ActivityItem } from "@/lib/types/activity";
import type { Album, Track } from "@/lib/types/library";

const mockGetActivityPage = getActivityPage as jest.Mock;
const mockCancelAurralAlbum = cancelAurralAlbum as jest.Mock;
const mockUseLibraryAlbum = useLibraryAlbum as jest.Mock;
const mockUseLibraryTracks = useLibraryTracks as jest.Mock;
const mockDeleteAurralAlbum = deleteAurralAlbum as jest.Mock;
const mockDeleteLibraryTrack = deleteLibraryTrack as jest.Mock;
const mockResearchAurralAlbum = researchAurralAlbum as jest.Mock;
const mockGetAlbumDownloadStatus = getAlbumDownloadStatus as jest.Mock;
const mockCoverArtImage = CoverArtImage as unknown as jest.Mock;
const mockUpdateLibraryFavorites = updateLibraryFavorites as jest.Mock;
const mockGetAlbumEditions = getAlbumEditions as jest.Mock;
const mockGetReleaseGroupTracks = getReleaseGroupTracks as jest.Mock;
const mockGetReleaseGroupPreviews = getReleaseGroupPreviews as jest.Mock;
const mockSetAlbumEdition = setAlbumEdition as jest.Mock;
const mockRequestTrackDownload = requestTrackDownload as jest.Mock;
const mockGetPluginActions = getPluginActions as jest.Mock;
const mockRunPluginAction = runPluginAction as jest.Mock;
const mockGetAlbumGroups = getAlbumGroups as jest.Mock;

const album: Album = {
  id: "14",
  canonicalId: "14",
  managed: true,
  artistId: "7",
  artistName: "Radiohead",
  mbid: "rg-1",
  albumName: "In Rainbows",
  title: "In Rainbows",
  releaseDate: "2007-10-10",
  monitored: true,
  statistics: { trackCount: 10, sizeOnDisk: 0, percentOfTracks: 0 },
};

/** What Play, Shuffle or a tapped row last queued. */
function queuedIds(): string[] {
  return mockStartQueue.mock.calls[0][0].map((item: { id: string }) => item.id);
}

function serveQueue(items: ActivityItem[], total = items.length) {
  mockGetActivityPage.mockResolvedValue({ items, total, paused: false });
}

/**
 * Open the page the way every caller does: through albumRouteParams, with the
 * status the calling row showed.
 */
async function openAlbumPage(
  album: Album,
  artistMbid = "artist-mb",
  rowStatus?: string,
) {
  mockParams = albumRouteParams(album, "Radiohead", artistMbid, rowStatus);
  mockUseLibraryAlbum.mockReturnValue({ data: album });
  const queryClient = new QueryClient({
    // React Query's default 5-minute gc timer outlives the test and keeps
    // Jest from exiting. Infinity skips the timer; mutations use 0, as in
    // flow-edit-test.
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false, gcTime: 0 },
    },
  });
  await render(
    <QueryClientProvider client={queryClient}>
      <AlbumDetailScreen />
    </QueryClientProvider>,
  );
  return queryClient;
}

beforeEach(async () => {
  jest.clearAllMocks();
  // Which album view was picked lives past a test, as past an album.
  resetAlbumGroupsViewForTests();
  await AsyncStorage.clear();
  mockHasPermission.mockReturnValue(true);
  mockUseLibraryTracks.mockReturnValue({ data: [], isLoading: false });
  mockCanAddToPlaylist = false;
  // Signed in, so each song has a URL to play.
  setBaseUrl("https://test.example");
  setAuthToken("test-token");
  // clearAllMocks keeps a test's edition, which would list rows in the next.
  mockGetReleaseGroupTracks.mockResolvedValue([]);
  mockGetReleaseGroupPreviews.mockResolvedValue({});
  // clearAllMocks keeps the last test's answer, whose download would go on.
  mockGetAlbumDownloadStatus.mockRejectedValue(
    new ApiError(404, "Album was not found in the library"),
  );
  serveQueue([]);
  mockGetPluginActions.mockResolvedValue({ actions: [], albumGroups: false });
  mockRunPluginAction.mockResolvedValue("Noted");
  jest.spyOn(Alert, "alert").mockImplementation((_title, _message, buttons) => {
    buttons?.find((button) => button.style === "destructive")?.onPress?.();
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("AlbumDetailScreen", () => {
  describe("an album on its way to the server", () => {
    const song = (
      trackName: string,
      statusLabel: string,
      trackNumber: number,
    ) => ({
      id: trackName,
      kind: "track_download",
      title: `${statusLabel} ${trackName}`,
      trackName,
      trackNumber,
      statusLabel,
      status:
        { Downloaded: "completed", Queued: "pending" }[statusLabel] ??
        "processing",
      playlistId: "library",
      libraryAlbumId: "14",
    });
    const albumRow = (children: object[]) =>
      ({
        ...song("In Rainbows", "Downloading", 1),
        id: "grab",
        kind: "album_download",
        children,
      }) as unknown as ActivityItem;

    beforeEach(() => {
      mockGetAlbumDownloadStatus.mockResolvedValue({
        status: "downloading",
        canCancel: true,
        counts: {
          total: 3,
          available: 0,
          pending: 1,
          downloading: 1,
          done: 1,
          cancel_requested: 0,
        },
      });
      serveQueue([
        albumRow([
          song("15 Step", "Downloaded", 1),
          song("Bodysnatchers", "Downloading", 2),
          song("Nude", "Queued", 3),
        ]),
      ]);
    });

    it("counts its songs on the chip, and lists each one behind it", async () => {
      await openAlbumPage(album);

      await fireEvent.press(await screen.findByText("Downloading 2 songs"));

      expect(
        screen.getByText("On your server · Downloading 2 songs"),
      ).toBeTruthy();
      expect(screen.getByLabelText("15 Step, Downloaded")).toBeTruthy();
      expect(screen.getByLabelText("Bodysnatchers, Downloading")).toBeTruthy();
      expect(screen.getByLabelText("Nude, Queued")).toBeTruthy();

      await fireEvent.press(screen.getByText("Show in Activity"));
      await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/activity"));
    });

    it("reads its songs again as soon as fewer are left", async () => {
      const queryClient = await openAlbumPage(album);
      await fireEvent.press(await screen.findByText("Downloading 2 songs"));
      expect(screen.getByLabelText("Bodysnatchers, Downloading")).toBeTruthy();

      serveQueue([
        albumRow([
          song("15 Step", "Downloaded", 1),
          song("Bodysnatchers", "Downloaded", 2),
          song("Nude", "Downloading", 3),
        ]),
      ]);
      mockGetAlbumDownloadStatus.mockResolvedValue({
        status: "downloading",
        counts: {
          total: 3,
          available: 0,
          pending: 0,
          downloading: 1,
          done: 2,
          cancel_requested: 0,
        },
      });
      // Only the status, as its own poll reads it.
      await act(() =>
        queryClient.invalidateQueries({
          queryKey: libraryKeys.downloadStatusesAll(),
        }),
      );

      expect(await screen.findByText("Downloading 1 song")).toBeTruthy();
      expect(
        await screen.findByLabelText("Bodysnatchers, Downloaded"),
      ).toBeTruthy();
    });

    it("stops the download only once confirmed", async () => {
      await openAlbumPage(album);
      await fireEvent.press(await screen.findByText("Downloading 2 songs"));
      const stop = () =>
        act(async () => {
          fireEvent.press(screen.getByText("Stop Download"));
        });

      jest
        .spyOn(Alert, "alert")
        .mockImplementationOnce((_title, _message, buttons) => {
          buttons?.find((button) => button.style === "cancel")?.onPress?.();
        });
      await stop();
      expect(Alert.alert).toHaveBeenCalledWith(
        "Stop Downloading “In Rainbows”?",
        undefined,
        expect.anything(),
      );
      expect(mockCancelAurralAlbum).not.toHaveBeenCalled();
      expect(screen.getByText("Stop Download")).toBeTruthy();

      await stop();
      expect(mockCancelAurralAlbum).toHaveBeenCalledWith("14");
      await waitFor(() =>
        expect(screen.queryByText("Stop Download")).toBeNull(),
      );
    });

    it("says when the server won't stop the download, and still shows it", async () => {
      mockCancelAurralAlbum.mockRejectedValueOnce(new Error("Server error"));
      await openAlbumPage(album);
      await fireEvent.press(await screen.findByText("Downloading 2 songs"));

      await act(async () => {
        fireEvent.press(screen.getByText("Stop Download"));
      });

      await waitFor(() =>
        expect(Burnt.toast).toHaveBeenCalledWith({
          title: "Couldn't stop the download",
          message: undefined,
          preset: "error",
        }),
      );
      expect(screen.getByText("Downloading 2 songs")).toBeTruthy();
    });

    it("shows the songs as loading until the queue answers", async () => {
      let answer: (page: object) => void = () => {};
      mockGetActivityPage.mockReturnValue(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      await openAlbumPage(album);

      await fireEvent.press(await screen.findByText("Downloading 2 songs"));

      expect(screen.getByLabelText("Loading")).toBeTruthy();
      expect(screen.queryByText(/^Couldn’t load|further down/)).toBeNull();

      await act(async () =>
        answer({
          items: [albumRow([song("Nude", "Queued", 3)])],
          total: 1,
          paused: false,
        }),
      );
      expect(await screen.findByLabelText("Nude, Queued")).toBeTruthy();
      expect(screen.queryByLabelText("Loading")).toBeNull();
    });

    it("offers a stop only when Aurral says this account may, whatever its permissions", async () => {
      mockHasPermission.mockImplementation((name) => name !== "addAlbum");
      const queryClient = await openAlbumPage(album);
      await fireEvent.press(await screen.findByText("Downloading 2 songs"));
      expect(screen.getByText("Stop Download")).toBeTruthy();

      // Its own songs are done, and another account's are still on their way.
      mockHasPermission.mockReturnValue(true);
      mockGetAlbumDownloadStatus.mockResolvedValue({
        status: "downloading",
        canCancel: false,
      });
      await act(() =>
        queryClient.invalidateQueries({
          queryKey: libraryKeys.downloadStatusesAll(),
        }),
      );

      await waitFor(() =>
        expect(screen.queryByText("Stop Download")).toBeNull(),
      );
      expect(screen.getByText("Show in Activity")).toBeTruthy();
    });

    it("says the songs are being added once they've all downloaded", async () => {
      mockGetAlbumDownloadStatus.mockResolvedValue({
        status: "downloading",
        counts: {
          total: 3,
          available: 0,
          pending: 0,
          downloading: 0,
          done: 3,
          cancel_requested: 0,
        },
      });
      await openAlbumPage(album);

      await fireEvent.press(await screen.findByText("Adding to Library…"));

      expect(screen.getByText(/^The downloads have finished/)).toBeTruthy();
      expect(screen.queryByText("Stop Download")).toBeNull();
    });

    it("still shows the download when its songs can't be read", async () => {
      mockGetActivityPage.mockRejectedValue(new Error("offline"));
      await openAlbumPage(album);

      await fireEvent.press(await screen.findByText("Downloading 2 songs"));

      expect(await screen.findByText("Couldn’t load its songs.")).toBeTruthy();
      expect(screen.getByText("Stop Download")).toBeTruthy();
    });

    it("says its songs couldn't be read though an older queue is on hand", async () => {
      const queryClient = await openAlbumPage(album);
      await fireEvent.press(await screen.findByText("Downloading 2 songs"));
      queryClient.setQueryData(activityKeys.downloads(), {
        items: [],
        total: 0,
      });

      mockGetActivityPage.mockRejectedValue(new Error("offline"));
      await act(() =>
        queryClient.invalidateQueries({ queryKey: activityKeys.downloads() }),
      );

      expect(await screen.findByText("Couldn’t load its songs.")).toBeTruthy();
    });

    it("says where its songs are when the queue is too long to reach them", async () => {
      serveQueue([], 250);
      await openAlbumPage(album);

      await fireEvent.press(await screen.findByText("Downloading 2 songs"));

      expect(await screen.findByText(/further down/)).toBeTruthy();
    });

    it("tells an open sheet when the whole album is in", async () => {
      const withFile = (id: string, trackName: string) => ({
        id,
        trackName,
        title: trackName,
        trackNumber: Number(id),
        hasFile: true,
        streamPath: `/library/stream/14/${id}`,
      });
      const queryClient = await openAlbumPage({
        ...album,
        statistics: { trackCount: 1, sizeOnDisk: 0, percentOfTracks: 0 },
      });
      await fireEvent.press(await screen.findByText("Downloading 2 songs"));

      mockUseLibraryTracks.mockReturnValue({
        data: [withFile("1", "15 Step")],
        isLoading: false,
      });
      mockGetAlbumDownloadStatus.mockResolvedValue({ status: "complete" });
      await act(() =>
        queryClient.invalidateQueries({
          queryKey: libraryKeys.downloadStatusesAll(),
        }),
      );

      expect(
        await screen.findByText("The whole album is in your Library."),
      ).toBeTruthy();
      expect(screen.getByText("Complete")).toBeTruthy();
    });

    it("tells an open sheet when the download ends short", async () => {
      const queryClient = await openAlbumPage(album);
      await fireEvent.press(await screen.findByText("Downloading 2 songs"));

      mockGetAlbumDownloadStatus.mockResolvedValue({ status: "partial" });
      await act(() =>
        queryClient.invalidateQueries({
          queryKey: libraryKeys.downloadStatusesAll(),
        }),
      );

      expect(await screen.findByText(/^Nothing is on its way/)).toBeTruthy();
      expect(screen.queryByText("Nude, Queued")).toBeNull();
    });
  });

  // As with no connection: nothing about the download can be read.
  it.each([
    ["the status its row showed", "downloading", "Downloading…"],
    ["its own status without one", undefined, "Monitored"],
  ])(
    "shows %s when the album's own can't be read",
    async (_name, rowStatus, chip) => {
      mockGetAlbumDownloadStatus.mockRejectedValue(new Error("offline"));
      mockGetActivityPage.mockRejectedValue(new Error("offline"));

      await openAlbumPage(album, "artist-mb", rowStatus);

      expect(await screen.findByText(chip)).toBeTruthy();
      if (!rowStatus) return;
      await fireEvent.press(screen.getByText(chip));
      expect(await screen.findByText("Couldn’t load its songs.")).toBeTruthy();
    },
  );

  it("looks for the download again once one of its songs is asked for", async () => {
    mockGetAlbumDownloadStatus.mockResolvedValue({ status: "partial" });
    mockUseLibraryTracks.mockReturnValue({
      data: [
        {
          id: "9",
          mbid: "mb-9",
          trackName: "Nude",
          title: "Nude",
          trackNumber: 3,
          hasFile: false,
        },
      ],
      isLoading: false,
    });
    await openAlbumPage(album);
    expect(await screen.findByText("Monitored")).toBeTruthy();
    expect(mockGetActivityPage).not.toHaveBeenCalled();

    mockGetAlbumDownloadStatus.mockResolvedValue({ status: "queued" });
    await act(async () => {
      fireEvent.press(screen.getByLabelText("Add Nude to Library"));
    });

    expect(await screen.findByText("Queued")).toBeTruthy();
  });

  describe("an album Aurral manages", () => {
    beforeEach(() => {
      mockGetAlbumDownloadStatus.mockResolvedValue({ status: "cancelled" });
    });

    it("sends re-search and delete by its Library id, and deletes the files", async () => {
      await openAlbumPage(album);

      const research = await screen.findByText("Re-search");
      await act(async () => {
        fireEvent.press(research);
      });
      await act(async () => {
        fireEvent.press(screen.getByText("Delete Album"));
      });

      expect(mockResearchAurralAlbum).toHaveBeenCalledWith(
        expect.objectContaining({ canonicalId: "14", monitored: true }),
        { mbid: "artist-mb", name: "Radiohead" },
      );
      expect(mockDeleteAurralAlbum).toHaveBeenCalledWith("14", true);
    });

    it("says when a re-search fails", async () => {
      mockResearchAurralAlbum.mockRejectedValueOnce(
        new Error("Server unavailable"),
      );
      await openAlbumPage(album);

      await fireEvent.press(await screen.findByText("Re-search"));

      await waitFor(() =>
        expect(Burnt.toast).toHaveBeenCalledWith({
          title: "Couldn't re-search album",
          message: "Server unavailable",
          preset: "error",
        }),
      );
    });

    it("offers an unmonitored album that isn't out yet for when it's out", async () => {
      mockGetAlbumDownloadStatus.mockResolvedValue({
        status: "unreleased",
        releaseDate: "2099-06-01",
      });
      await openAlbumPage({
        ...album,
        monitored: false,
        releaseDate: "2099-06-01",
      });

      expect(await screen.findByText("Download When It's Out")).toBeTruthy();
    });

    it("asks again whether the artist is in the library, since its last album can take it along", async () => {
      const queryClient = await openAlbumPage(album);
      const membership = libraryKeys.artistLookup("artist-mb");
      queryClient.setQueryData(membership, { "artist-mb": true });

      await act(async () => {
        fireEvent.press(screen.getByText("Delete Album"));
      });

      expect(queryClient.getQueryState(membership)?.isInvalidated).toBe(true);
    });

    it("hides both actions from a user who may not take them", async () => {
      mockHasPermission.mockReturnValue(false);
      await openAlbumPage(album);
      await screen.findByText("Cancelled");

      expect(screen.queryByText("Re-search")).toBeNull();
      expect(screen.queryByText("Delete Album")).toBeNull();
    });
  });

  it("refreshes the whole-library album list and genre counts after a delete", async () => {
    const queryClient = await openAlbumPage(album);
    // The screens the page was opened from, still counting the album.
    const albumsView = libraryKeys.albumsAll({
      genre: "",
      query: "",
      sort: "name",
      direction: "asc",
      status: null,
      favorite: false,
    });
    queryClient.setQueryData(albumsView, { pages: [], pageParams: [] });
    queryClient.setQueryData(libraryKeys.genres(), []);

    await act(async () => {
      fireEvent.press(screen.getByText("Delete Album"));
    });

    expect(queryClient.getQueryState(albumsView)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(libraryKeys.genres())?.isInvalidated).toBe(
      true,
    );
  });

  describe("favorites", () => {
    const track: Track = {
      id: "100",
      mbid: "",
      trackName: "Nude",
      title: "Nude",
      trackNumber: 3,
      hasFile: true,
      size: 0,
      quality: null,
      identityKey: "recording:nude",
    };

    async function openTrackMenu(overrides: Partial<Track> = {}) {
      mockUseLibraryTracks.mockReturnValue({
        data: [{ ...track, ...overrides }],
        isLoading: false,
      });
      const queryClient = await openAlbumPage(album);
      await fireEvent.press(screen.getByLabelText("More actions for Nude"));
      return queryClient;
    }

    it("stars a track from its three dots, by the id the server uses", async () => {
      await openTrackMenu({ userFavorite: false });

      await act(async () => {
        fireEvent.press(screen.getByText("Add to Favorites"));
      });

      expect(mockUpdateLibraryFavorites).toHaveBeenCalledWith(
        ["song:recording:nude"],
        true,
      );
    });

    it("offers to remove a track that is already a favorite", async () => {
      await openTrackMenu({ userFavorite: true });

      await act(async () => {
        fireEvent.press(screen.getByText("Remove from Favorites"));
      });

      expect(mockUpdateLibraryFavorites).toHaveBeenCalledWith(
        ["song:recording:nude"],
        false,
      );
    });

    const favoriteAlbum: Album = {
      ...album,
      identityKey: "release-group:in-rainbows",
      userFavorite: false,
    };

    it.each([
      [false, "Add In Rainbows to favorites", true],
      [true, "Remove In Rainbows from favorites", false],
    ])(
      "toggles the whole album from the heart beside Play when userFavorite is %s",
      async (userFavorite, label, starred) => {
        await openAlbumPage({ ...favoriteAlbum, userFavorite });

        await act(async () => {
          fireEvent.press(screen.getByLabelText(label));
        });

        expect(mockUpdateLibraryFavorites).toHaveBeenCalledWith(
          ["album:release-group:in-rainbows"],
          starred,
        );
      },
    );

    it("fills the heart on the tap, before the server answers", async () => {
      let finishToggle = (_value: unknown) => {};
      mockUpdateLibraryFavorites.mockReturnValueOnce(
        new Promise((resolve) => {
          finishToggle = resolve;
        }),
      );
      await openAlbumPage(favoriteAlbum);

      await act(async () => {
        fireEvent.press(screen.getByLabelText("Add In Rainbows to favorites"));
      });

      expect(
        screen.getByLabelText("Remove In Rainbows from favorites"),
      ).toBeTruthy();

      // Left pending, the mutation keeps Jest from exiting.
      await act(async () => {
        finishToggle({});
      });
    });

    it("empties the heart again when the server refuses", async () => {
      mockUpdateLibraryFavorites.mockRejectedValueOnce(new Error("refused"));
      await openAlbumPage(favoriteAlbum);

      await act(async () => {
        fireEvent.press(screen.getByLabelText("Add In Rainbows to favorites"));
      });

      expect(
        screen.getByLabelText("Add In Rainbows to favorites"),
      ).toBeTruthy();
    });

    it("hides the heart when the canonical record cannot name the album", async () => {
      await openAlbumPage(album);

      expect(screen.queryByLabelText(/to favorites$/)).toBeNull();
    });

    it("holds the heart's place while the album loads, and ignores a tap", async () => {
      const queryClient = await openAlbumPage(album);
      mockUseLibraryAlbum.mockReturnValue({ data: undefined, isPending: true });
      await screen.rerender(
        <QueryClientProvider client={queryClient}>
          <AlbumDetailScreen />
        </QueryClientProvider>,
      );

      await act(async () => {
        fireEvent.press(screen.getByLabelText(/to favorites$/));
      });

      expect(mockUpdateLibraryFavorites).not.toHaveBeenCalled();
    });

    it("refreshes every cached favorite flag and the favorites list after a toggle", async () => {
      const queryClient = await openTrackMenu();
      const keys = [
        libraryKeys.tracks("14"),
        libraryKeys.album("14"),
        libraryKeys.canonicalArtist("artist-mb"),
        libraryKeys.favorites(),
      ];
      keys.forEach((key) => queryClient.setQueryData(key, []));

      await act(async () => {
        fireEvent.press(screen.getByText("Add to Favorites"));
      });

      keys.forEach((key) => {
        expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
      });
    });
  });

  it("reads the album's status by its Library id and says when an unreleased one downloads", async () => {
    mockGetAlbumDownloadStatus.mockResolvedValue({
      status: "unreleased",
      releaseDate: "2027-03-05",
    });

    await openAlbumPage({ ...album, releaseDate: "2027-03-05" });

    expect(await screen.findByText("Downloads Mar 5, 2027")).toBeTruthy();
    expect(mockGetAlbumDownloadStatus).toHaveBeenCalledWith("14");
  });

  it("loads the hero cover from the server's artwork path, from the live record once it loads", async () => {
    // No MBID, so the server's path is the only way to a cover.
    const row: Album = {
      ...album,
      mbid: "",
      coverUrl: "/api/library/artwork/album/14?v=1",
    };
    mockParams = albumRouteParams(row, "Radiohead", "artist-mb");
    mockUseLibraryAlbum.mockReturnValue({ data: undefined });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    });
    const page = () => (
      <QueryClientProvider client={queryClient}>
        <AlbumDetailScreen />
      </QueryClientProvider>
    );
    const heroCoverUrl = () => mockCoverArtImage.mock.lastCall?.[0].coverUrl;

    const { rerender } = await render(page());
    expect(heroCoverUrl()).toBe("/api/library/artwork/album/14?v=1");

    // The artwork changed on the server after the row was read.
    mockUseLibraryAlbum.mockReturnValue({
      data: { ...row, coverUrl: "/api/library/artwork/album/14?v=2" },
    });
    await rerender(page());
    expect(heroCoverUrl()).toBe("/api/library/artwork/album/14?v=2");
  });

  it("says when the album's tracks can't load, and tries again", async () => {
    const refetch = jest.fn(() => Promise.resolve());
    mockUseLibraryTracks.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch,
    });
    await openAlbumPage(album);

    expect(
      await screen.findByText("Couldn't load this album's tracks"),
    ).toBeTruthy();
    expect(screen.queryByText("No tracks available")).toBeNull();
    await fireEvent.press(screen.getByText("Try Again"));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it("hands the player the album's cover", async () => {
    mockUseLibraryTracks.mockReturnValue({
      data: [
        {
          id: "1",
          mbid: "",
          trackName: "Reckoner",
          title: "Reckoner",
          trackNumber: 1,
          hasFile: true,
          size: 1,
          quality: null,
          streamPath: "/library/canonical-stream/14/1",
        },
      ],
      isLoading: false,
    });
    await openAlbumPage({
      ...album,
      coverUrl: "/api/library/albums/14/cover?v=1",
    });

    await fireEvent.press(screen.getByText("Play"));

    expect(mockStartQueue).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          id: "1",
          coverPath: "/api/library/albums/14/cover?v=1",
        }),
      ],
      expect.objectContaining({
        coverPath: "/api/library/albums/14/cover?v=1",
      }),
      { shuffled: false },
    );
  });

  it("shuffles the album from the icon-only button", async () => {
    mockUseLibraryTracks.mockReturnValue({
      data: [
        {
          id: "1",
          trackName: "Nude",
          hasFile: true,
          streamPath: "/library/stream/14/1",
        },
      ],
      isLoading: false,
    });
    await openAlbumPage(album);

    await fireEvent.press(screen.getByLabelText("Shuffle In Rainbows"));

    expect(queuedIds()).toEqual(["1"]);
    expect(mockStartQueue.mock.calls[0][2]).toEqual({ shuffled: true });
  });

  it("runs a plugin's album action on the Library album", async () => {
    const noteAlbum = {
      pluginId: "eden",
      pluginName: "Eden",
      id: "album",
      label: "Note this album",
      target: "album",
    };
    mockGetPluginActions.mockResolvedValue({
      actions: [noteAlbum],
      albumGroups: false,
    });
    await openAlbumPage(album);

    await fireEvent.press(await screen.findByText("Note this album"));

    expect(mockRunPluginAction).toHaveBeenCalledWith(noteAlbum, {
      albumId: "14",
    });
  });

  describe("deleting a song", () => {
    const song = (id: string, trackName: string): Track => ({
      id,
      mbid: "",
      trackName,
      title: trackName,
      trackNumber: Number(id) - 99,
      hasFile: true,
      size: 0,
      quality: "FLAC",
      streamPath: `/library/stream/14/${id}`,
      sources: ["aurral"],
    });

    afterEach(() => {
      mockFocused = true;
    });

    it.each([
      // The album leaves the Library with its last song.
      { songs: [song("100", "Nude")], focused: true, leaves: true },
      {
        songs: [song("100", "Nude"), song("101", "Reckoner")],
        focused: true,
        leaves: false,
      },
      // Another page has opened over it, and must not be popped.
      { songs: [song("100", "Nude")], focused: false, leaves: false },
    ])(
      "leaves the page only when the album's last song goes, while it shows: $leaves",
      async ({ songs, focused, leaves }) => {
        mockUseLibraryTracks.mockReturnValue({ data: songs, isLoading: false });
        // The list read after the delete no longer has the song.
        mockDeleteLibraryTrack.mockImplementation(async () => {
          mockUseLibraryTracks.mockReturnValue({
            data: songs.slice(1),
            isLoading: false,
          });
          return { success: true };
        });
        await openAlbumPage(album);
        await fireEvent.press(screen.getByLabelText("More actions for Nude"));
        mockFocused = focused;

        await act(async () => {
          fireEvent.press(screen.getByText("Delete from Library"));
        });

        expect(mockDeleteLibraryTrack).toHaveBeenCalledWith("100");
        expect(mockBack).toHaveBeenCalledTimes(leaves ? 1 : 0);
      },
    );

    it("still lists and counts a song Aurral dropped from the album", async () => {
      // After the delete the server counts two of two; the edition lists three.
      mockUseLibraryTracks.mockReturnValue({
        data: [song("100", "Airbag"), song("102", "Lucky")],
        isLoading: false,
      });
      mockGetReleaseGroupTracks.mockResolvedValue(
        ["Airbag", "Karma Police", "Lucky"].map((title, index) => ({
          id: `rec-${index + 1}`,
          title,
          trackNumber: index + 1,
          discNumber: 1,
          length: null,
          popular: false,
        })),
      );
      mockGetReleaseGroupPreviews.mockResolvedValue({
        "rec-2": { preview_url: "/api/deezer/preview/2.mp3" },
      });

      await openAlbumPage({
        ...album,
        statistics: {
          trackCount: 2,
          trackFileCount: 2,
          sizeOnDisk: 0,
          percentOfTracks: 100,
        },
      });

      expect(
        await screen.findByLabelText("Karma Police, preview"),
      ).toBeTruthy();
      expect(screen.getByText("2007 · 2/3 tracks")).toBeTruthy();
      const count = StyleSheet.flatten(
        screen.getByText("2/3 tracks").props.style,
      );
      expect(count.color).toBe(PLAYER_FOREGROUND.dark.warning);
      expect(screen.getByText("Monitored")).toBeTruthy();
    });

    it("plays previews of a dropped song and a listed one with no file, in their places", async () => {
      mockUseLibraryTracks.mockReturnValue({
        data: [
          { ...song("100", "Airbag"), mbid: "rec-1" },
          {
            ...song("102", "Lucky"),
            mbid: "rec-3",
            hasFile: false,
            streamPath: null,
          },
        ],
        isLoading: false,
      });
      mockGetReleaseGroupTracks.mockResolvedValue(
        ["Airbag", "Karma Police", "Lucky"].map((title, index) => ({
          id: `rec-${index + 1}`,
          title,
          trackNumber: index + 1,
          discNumber: 1,
          length: 264000,
          popular: false,
        })),
      );
      mockGetReleaseGroupPreviews.mockResolvedValue({
        "rec-2": { preview_url: "/api/deezer/preview/2.mp3" },
      });
      await openAlbumPage(album);

      expect(await screen.findAllByText("Preview")).toHaveLength(2);
      await fireEvent.press(screen.getByLabelText("Karma Police, preview"));

      expect(mockStartQueue).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            id: "100",
            streamPath: "/library/stream/14/100",
          }),
          expect.objectContaining({
            id: "rec-2",
            title: "Karma Police",
            artist: "Radiohead",
            duration: 264,
            clipPath: "/api/deezer/preview/2.mp3",
            isPreview: true,
          }),
          expect.objectContaining({
            id: "102",
            title: "Lucky",
            isPreview: true,
          }),
        ],
        expect.objectContaining({ albumTitle: "In Rainbows" }),
        { startId: "rec-2" },
      );

      await fireEvent.press(screen.getByText("Play Next"));
      expect(
        mockPlayItemsNext.mock.calls[0][0].map(({ id }: { id: string }) => id),
      ).toEqual(["100", "rec-2", "102"]);
    });

    it("asks for a dropped song, and a listed one with no file, in this album", async () => {
      mockUseLibraryTracks.mockReturnValue({
        data: [
          { ...song("100", "Airbag"), mbid: "rec-1" },
          // Listed, but its file never arrived.
          {
            ...song("102", "Lucky"),
            mbid: "rec-3",
            hasFile: false,
            streamPath: null,
          },
        ],
        isLoading: false,
      });
      mockGetReleaseGroupTracks.mockResolvedValue(
        ["Airbag", "Karma Police", "Lucky"].map((title, index) => ({
          id: `rec-${index + 1}`,
          title,
          trackNumber: index + 1,
          discNumber: 1,
          releaseMbid: "rel-ok",
          length: 264000,
          popular: false,
        })),
      );
      await openAlbumPage(album);

      await fireEvent.press(
        await screen.findByLabelText("Add Karma Police to Library"),
      );
      await fireEvent.press(screen.getByLabelText("Add Lucky to Library"));

      expect(screen.queryByLabelText("Add Airbag to Library")).toBeNull();
      const albumFields = {
        artistName: "Radiohead",
        albumName: "In Rainbows",
        artistMbid: "artist-mb",
        albumMbid: "rg-1",
        releaseYear: 2007,
        discNumber: 1,
      };
      expect(mockRequestTrackDownload.mock.calls).toEqual([
        [
          {
            ...albumFields,
            trackName: "Karma Police",
            trackMbid: "rec-2",
            releaseMbid: "rel-ok",
            durationMs: 264000,
            trackNumber: 2,
          },
        ],
        [
          {
            ...albumFields,
            trackName: "Lucky",
            trackMbid: "rec-3",
            trackNumber: 3,
            libraryTrackId: "102",
          },
        ],
      ]);
    });
  });

  describe("radio", () => {
    it("starts the album's station by its Library id", async () => {
      await openAlbumPage(album);

      await fireEvent.press(screen.getByText("Start Radio"));

      expect(mockStartRadio).toHaveBeenCalledWith({
        seed: { albumIds: ["14"] },
        label: "In Rainbows",
      });
    });

    it("waits for the Library record, which names the album", async () => {
      const queryClient = await openAlbumPage(album);
      mockUseLibraryAlbum.mockReturnValue({ data: undefined, isPending: true });
      await screen.rerender(
        <QueryClientProvider client={queryClient}>
          <AlbumDetailScreen />
        </QueryClientProvider>,
      );

      expect(screen.queryByText("Start Radio")).toBeNull();
    });

    it("starts a track's station from its three dots, playing the track first", async () => {
      // The track plays from a stream URL, which takes the session.
      setBaseUrl("https://test.example");
      setAuthToken("test-token");
      mockUseLibraryTracks.mockReturnValue({
        data: [
          {
            id: "100",
            mbid: "",
            trackName: "Nude",
            title: "Nude",
            trackNumber: 3,
            hasFile: true,
            size: 1,
            quality: null,
            streamPath: "/library/stream/14/100",
          },
        ],
        isLoading: false,
      });
      await openAlbumPage(album);
      await fireEvent.press(screen.getByLabelText("More actions for Nude"));

      // The sheet's row, not the album menu's action of the same name.
      await fireEvent.press(
        screen.getByRole("button", { name: "Start Radio" }),
      );

      expect(mockStartRadio).toHaveBeenCalledWith(
        { seed: { trackIds: ["100"], artists: [] }, label: "Nude" },
        expect.objectContaining({ id: "100", title: "Nude" }),
      );
    });
  });

  it("opens an artist with no MBID by its Library id", async () => {
    await openAlbumPage(album, "");

    await fireEvent.press(screen.getByText("Radiohead"));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/artist/[mbid]",
      params: { mbid: "7", name: "Radiohead" },
    });
  });

  it("hides the album actions for an album Aurral doesn't manage", async () => {
    await openAlbumPage({ ...album, managed: false });

    // The menu itself renders; only the actions the routes would refuse are gone.
    expect(screen.getByText("View on Last.fm")).toBeTruthy();
    expect(screen.queryByText("Re-search")).toBeNull();
    expect(screen.queryByText("Delete Album")).toBeNull();
    expect(mockGetAlbumDownloadStatus).not.toHaveBeenCalled();
  });

  describe("saving offline", () => {
    const savedTracks = [
      {
        id: "1",
        trackName: "15 Step",
        trackNumber: 1,
        hasFile: true,
        size: 30_000_000,
        streamPath: "/library/canonical-stream/14/1",
        streamFormat: "flac",
      },
      {
        id: "2",
        trackName: "Bodysnatchers",
        trackNumber: 2,
        hasFile: true,
        size: 32_000_000,
        streamPath: "/library/canonical-stream/14/2",
        streamFormat: "flac",
      },
    ] as Track[];

    /** Lets the saved library's reads, writes and downloads land. */
    async function settle() {
      for (let i = 0; i < 5; i++) {
        await new Promise((resolve) => setImmediate(resolve));
      }
    }

    async function saveFromToolbar() {
      await act(async () => {
        fireEvent.press(screen.getByLabelText("Save offline"));
        await settle();
      });
      await act(async () => {
        while (downloads.length > 0) {
          downloads.shift()!.finish(1_000);
          await settle();
        }
      });
    }

    beforeEach(async () => {
      setBaseUrl("https://music.example");
      setAuthToken("session-token");
      setSavedLibraryUser(1);
      await settle();
      mockUseLibraryTracks.mockReturnValue({
        data: savedTracks,
        isLoading: false,
      });
    });

    afterEach(async () => {
      await forgetSavedLibrary();
      setSavedLibraryUser(null);
    });

    it("shows the size before saving, the progress while saving, and a filled button once it's all saved", async () => {
      await openAlbumPage(album);
      expect(screen.getByText("2007 · 2/10 tracks · 62 MB")).toBeTruthy();

      await act(async () => {
        fireEvent.press(screen.getByLabelText("Save offline"));
        await settle();
      });
      expect(screen.getByText("Saving 0 of 2")).toBeTruthy();
      expect(screen.getByLabelText("Saving offline")).toBeTruthy();
      // The server's chip stays its own.
      expect(screen.getByText("Monitored")).toBeTruthy();

      await act(async () => {
        downloads.shift()!.finish(30_000_000);
        await settle();
      });
      expect(screen.getByText("Saving 1 of 2")).toBeTruthy();

      await act(async () => {
        downloads.shift()!.finish(32_000_000);
        await settle();
      });
      expect(screen.getByLabelText("Saved offline")).toBeTruthy();
      expect(screen.queryByText(/Saving/)).toBeNull();
    });

    it("saves one song from its menu, and offers to take it off the phone again", async () => {
      await openAlbumPage(album);

      await fireEvent.press(screen.getByLabelText("More actions for 15 Step"));
      await act(async () => {
        fireEvent.press(screen.getByText("Save Offline"));
        await settle();
      });
      expect(downloads.map((download) => download.destination)).toEqual([
        "file:///documents/saved-offline/1.flac",
      ]);
      await act(async () => {
        downloads.shift()!.finish(30_000_000);
        await settle();
      });

      await fireEvent.press(screen.getByLabelText("More actions for 15 Step"));
      expect(screen.getByText("Remove from Phone")).toBeTruthy();
      // The album itself isn't saved.
      expect(screen.getByLabelText("Save offline")).toBeTruthy();
    });

    it("says a song of a saved album goes with it, and won't remove it alone", async () => {
      await openAlbumPage(album);
      await saveFromToolbar();

      await fireEvent.press(screen.getByLabelText("More actions for 15 Step"));
      const savedWith = screen.getByRole("button", {
        name: "Saved with “In Rainbows”",
      });
      expect(savedWith.props.accessibilityState).toEqual({ disabled: true });
      await fireEvent.press(savedWith);

      expect(fakeFileExists("file:///documents/saved-offline/1.flac")).toBe(
        true,
      );
    });

    it("removes a saved album from the phone once the listener agrees", async () => {
      await openAlbumPage(album);
      await saveFromToolbar();

      await act(async () => {
        fireEvent.press(screen.getByLabelText("Saved offline"));
        await settle();
      });

      expect(Alert.alert).toHaveBeenCalledWith(
        "Remove “In Rainbows” from Phone?",
        expect.any(String),
        expect.any(Array),
      );
      expect(screen.getByLabelText("Save offline")).toBeTruthy();
      expect(fakeFileExists("file:///documents/saved-offline/1.flac")).toBe(
        false,
      );
    });

    it("lists and plays a saved album's tracks when the server can't send them", async () => {
      await openAlbumPage(album);
      await saveFromToolbar();
      await screen.unmount();
      mockUseLibraryTracks.mockReturnValue({
        data: undefined,
        isLoading: false,
      });

      await openAlbumPage(album);
      expect(screen.getByText("Bodysnatchers")).toBeTruthy();
      await fireEvent.press(screen.getByText("Play"));

      expect(queuedIds()).toEqual(["1", "2"]);
    });
  });
  it("lists and heads the tracks by their places on the Library's edition", async () => {
    // The Library also links two tracks at a one-disc pressing's running
    // numbers, and lists that link first.
    const track = (
      id: string,
      title: string,
      trackNumber: number,
      discTitle: string | null,
    ) =>
      ({
        id,
        mbid: `rec-${id}`,
        trackName: title,
        title,
        trackNumber,
        discNumber: 1,
        discTitle,
        hasFile: true,
        streamPath: `/library/stream/14/${id}`,
      }) as Track;
    const illegal = track("1", "Illegal", 1, "Originals");
    const remix = track("2", "Illegal (Nia Archives remix)", 13, null);
    const romeo = track("3", "Romeo", 12, "Originals");
    mockUseLibraryTracks.mockReturnValue({
      data: [illegal, romeo, remix],
      isLoading: false,
    });
    // MusicBrainz names only the second disc; the files name the first.
    mockGetReleaseGroupTracks.mockResolvedValue(
      (
        [
          ["rec-1", 1, 1, null],
          ["rec-3", 1, 2, null],
          ["rec-2", 2, 1, "Remixes"],
        ] as const
      ).map(([id, discNumber, trackNumber, discTitle]) => ({
        id,
        title: id,
        trackNumber,
        discNumber,
        discTitle,
        length: null,
      })),
    );

    await openAlbumPage(album);

    expect(await screen.findByText("Disc 2 · Remixes")).toBeTruthy();
    expect(screen.getByText("Disc 1 · Originals")).toBeTruthy();
    expect(mockGetReleaseGroupTracks).toHaveBeenCalledWith("rg-1", undefined);
    await fireEvent.press(screen.getByText("Play"));
    expect(queuedIds()).toEqual([illegal.id, romeo.id, remix.id]);
  });

  it("names each track's artist under its title, else the album's", async () => {
    const track = (id: string, title: string, artistName?: string) =>
      ({
        id,
        mbid: "",
        trackName: title,
        title,
        trackNumber: Number(id),
        hasFile: true,
        streamPath: `/library/stream/14/${id}`,
        artistName,
      }) as Track;
    mockUseLibraryTracks.mockReturnValue({
      data: [
        track("1", "Starting from Zero", "Justice feat. Michael McDonald"),
        track("2", "Nude"),
      ],
      isLoading: false,
    });

    await openAlbumPage(album);

    expect(
      await screen.findByText("Justice feat. Michael McDonald"),
    ).toBeTruthy();
    // The hero's artist line, and the uncredited track's row.
    expect(screen.getAllByText("Radiohead")).toHaveLength(2);
  });

  it("waits for the edition's places before listing the tracks", async () => {
    let answer!: (tracks: unknown[]) => void;
    mockGetReleaseGroupTracks.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    mockUseLibraryTracks.mockReturnValue({
      data: [
        {
          id: "101",
          mbid: "rec-1",
          trackName: "Nude",
          title: "Nude",
          trackNumber: 1,
          hasFile: true,
          streamPath: "/library/stream/14/101",
        } as Track,
      ],
      isLoading: false,
    });

    await openAlbumPage(album);
    expect(screen.queryByText("Nude")).toBeNull();

    await act(async () => answer([]));
    expect(screen.getByText("Nude")).toBeTruthy();
  });

  it("marks the tracks the album's edition flags as popular", async () => {
    const track = (id: string, title: string, trackNumber: number) =>
      ({
        id,
        mbid: `rec-${id}`,
        trackName: title,
        title,
        trackNumber,
        discNumber: 1,
        hasFile: true,
        streamPath: `/library/stream/14/${id}`,
      }) as Track;
    mockUseLibraryTracks.mockReturnValue({
      data: [track("1", "Airbag", 1), track("2", "Paranoid Android", 2)],
      isLoading: false,
    });
    mockGetReleaseGroupTracks.mockResolvedValue(
      (
        [
          ["rec-1", false],
          ["rec-2", true],
        ] as const
      ).map(([id, popular], index) => ({
        id,
        title: id,
        trackNumber: index + 1,
        discNumber: 1,
        length: null,
        popular,
      })),
    );

    await openAlbumPage(album);

    const [flame, ...others] = await screen.findAllByLabelText(
      "Popular on this album",
    );
    expect(others).toHaveLength(0);
    const titleLine = screen.getByText("Paranoid Android").parent!.parent!;
    expect(within(titleLine).getByLabelText("Popular on this album")).toBe(
      flame,
    );
  });

  describe("a plugin's album groups", () => {
    const track = (
      id: string,
      trackName: string,
      trackNumber: number,
      durationMs: number,
    ) =>
      ({
        id,
        mbid: "",
        trackName,
        title: trackName,
        trackNumber,
        durationMs,
        hasFile: true,
        streamPath: `/library/stream/14/${id}`,
        artistName: "Berliner Philharmoniker · Herbert von Karajan",
      }) as Track;
    const allegro = track(
      "101",
      "Symphony No. 4 in E minor, Op. 98: I. Allegro non troppo",
      1,
      754_000,
    );
    const andante = track(
      "102",
      "Symphony No. 4 in E minor, Op. 98: II. Andante moderato",
      2,
      690_000,
    );
    const overture = track("103", "Academic Festival Overture", 3, 600_000);
    const byWork: AlbumGroups = {
      tab: "By work",
      groups: [
        {
          label: "Johannes Brahms",
          title: "Symphony No. 4 in E minor, Op. 98",
          detail: "Recorded 1963",
          tracks: [
            {
              trackId: 101,
              number: "I",
              title: "Allegro non troppo",
              artist: "Berliner Philharmoniker",
            },
            { trackId: 102, number: "II", title: "Andante moderato" },
          ],
        },
      ],
    };

    beforeEach(() => {
      mockGetPluginActions.mockResolvedValue({
        actions: [],
        albumGroups: true,
      });
      mockGetAlbumGroups.mockResolvedValue(byWork);
      mockUseLibraryTracks.mockReturnValue({
        data: [allegro, andante, overture],
        isLoading: false,
      });
    });

    it("lists the album under the plugin's headings, in album order", async () => {
      await openAlbumPage(album);

      expect(await screen.findByText("By work")).toBeTruthy();
      expect(mockGetAlbumGroups).toHaveBeenCalledWith("14", expect.anything());
      expect(screen.getByText("Johannes Brahms")).toBeTruthy();
      expect(
        screen.getByText("Symphony No. 4 in E minor, Op. 98"),
      ).toBeTruthy();
      expect(screen.getByText("Recorded 1963")).toBeTruthy();
      // The two movements' lengths together.
      expect(screen.getByText("24:04")).toBeTruthy();
      expect(screen.getByText("Allegro non troppo")).toBeTruthy();
      expect(screen.getByText("Berliner Philharmoniker")).toBeTruthy();
      expect(screen.getByText("Andante moderato")).toBeTruthy();
      expect(screen.getAllByText("II").length).toBeGreaterThan(0);
      expect(screen.getByText("Other tracks")).toBeTruthy();
      expect(screen.getByText("Academic Festival Overture")).toBeTruthy();
      expect(screen.queryByText(allegro.trackName)).toBeNull();
    });

    it("marks the shown view's tab as selected", async () => {
      await openAlbumPage(album);
      await screen.findByText("By work");

      expect(
        screen.getByRole("tab", { name: "By work", selected: true }),
      ).toBeTruthy();
      expect(
        screen.getByRole("tab", { name: "By track", selected: false }),
      ).toBeTruthy();
    });

    it("plays the album in its order, under the tracks' own names", async () => {
      await openAlbumPage(album);
      await screen.findByText("Allegro non troppo");

      await fireEvent.press(screen.getByText("Play"));

      expect(
        mockStartQueue.mock.calls[0][0].map(
          ({ title }: { title: string }) => title,
        ),
      ).toEqual([allegro.trackName, andante.trackName, overture.trackName]);
    });

    it("switches to By track, and remembers it", async () => {
      await openAlbumPage(album);

      await fireEvent.press(await screen.findByText("By track"));

      expect(screen.getByText(allegro.trackName)).toBeTruthy();
      expect(screen.queryByText("Allegro non troppo")).toBeNull();
      expect(screen.queryByText("Other tracks")).toBeNull();
      expect(await AsyncStorage.getItem("album_groups_view")).toBe("tracks");
    });

    it("keeps the plain list, with no tabs, when the plugin fails", async () => {
      mockGetAlbumGroups.mockRejectedValue(
        new Error("Plugin album groups failed"),
      );
      await openAlbumPage(album);

      expect(await screen.findByText(allegro.trackName)).toBeTruthy();
      await waitFor(() => expect(mockGetAlbumGroups).toHaveBeenCalled());
      expect(screen.queryByText("By work")).toBeNull();
      expect(screen.queryByText("By track")).toBeNull();
    });

    it("asks for no groups when no plugin groups albums", async () => {
      mockGetPluginActions.mockResolvedValue({
        actions: [],
        albumGroups: false,
      });
      await openAlbumPage(album);

      expect(await screen.findByText(allegro.trackName)).toBeTruthy();
      expect(mockGetAlbumGroups).not.toHaveBeenCalled();
      expect(screen.queryByText("By work")).toBeNull();
    });
  });

  describe("editions", () => {
    const editions = [
      { id: "rel-std", name: "Standard", date: "1997-05-21", trackCount: 12 },
      {
        id: "rel-cx",
        name: "Collector's edition",
        date: "2009-03-23",
        trackCount: 4,
      },
    ];
    const libraryTrack = (
      id: string,
      mbid: string,
      trackName: string,
      trackNumber: number,
    ) =>
      ({
        id,
        mbid,
        trackName,
        title: trackName,
        trackNumber,
        hasFile: true,
        streamPath: `/library/stream/14/${id}`,
      }) as Track;
    const airbag = libraryTrack("101", "rec-1", "Airbag", 1);
    const paranoid = libraryTrack("102", "rec-2", "Paranoid Android", 2);
    // Scanned without a recording tag, so only its title and place match.
    const alien = libraryTrack("103", "", "Subterranean Homesick Alien", 3);
    const bonus = libraryTrack("104", "rec-9", "Polyethylene", 13);

    beforeEach(() => {
      mockUseLibraryTracks.mockReturnValue({
        data: [airbag, paranoid, alien, bonus],
        isLoading: false,
      });
      mockGetAlbumEditions.mockResolvedValue({ editions, library: "rel-std" });
      // The edition runs in another order than the Library's.
      const collectorsTracks = [
        ["rec-2", "Paranoid Android"],
        ["rec-1", "Airbag"],
        ["rec-3", "Subterranean Homesick Alien"],
        ["rec-4", "Lull"],
      ].map(([id, title], index) => ({
        id,
        mbid: id,
        title,
        trackNumber: index + 1,
        discNumber: 1,
        length: null,
        releaseMbid: "rel-cx",
        popular: id === "rec-4",
      }));
      // The Library's own edition lists nothing, so its tracks keep their
      // places.
      mockGetReleaseGroupTracks.mockImplementation(
        async (_mbid: string, release?: string) =>
          release === "rel-cx" ? collectorsTracks : [],
      );
      mockGetReleaseGroupPreviews.mockResolvedValue({
        "rec-4": { preview_url: "/api/deezer/preview/4.mp3" },
      });
    });

    async function previewCollectorsEdition() {
      await openAlbumPage(album);
      await fireEvent.press(
        await screen.findByLabelText(/^Collector's edition/),
      );
      await screen.findByText("Your Library has the Standard edition.");
    }

    it("leaves a plugin's album groups out of another edition's list", async () => {
      mockGetPluginActions.mockResolvedValue({
        actions: [],
        albumGroups: true,
      });
      mockGetAlbumGroups.mockResolvedValue({
        tab: "By side",
        groups: [{ title: "Side A", tracks: [{ trackId: 101 }] }],
      });
      await openAlbumPage(album);
      expect(await screen.findByText("Side A")).toBeTruthy();

      await fireEvent.press(
        await screen.findByLabelText(/^Collector's edition/),
      );
      await screen.findByText("Your Library has the Standard edition.");

      expect(screen.queryByText("By side")).toBeNull();
      expect(screen.queryByText("Side A")).toBeNull();
    });

    it("lists another edition's tracks, and plays them in its order", async () => {
      await previewCollectorsEdition();

      expect(mockGetReleaseGroupTracks).toHaveBeenCalledWith("rg-1", "rel-cx");
      // Only the missing track is a preview, with the edition's popular flag.
      expect(
        screen.getByLabelText("Lull, preview, Popular on this album"),
      ).toBeTruthy();
      expect(screen.getAllByText("Preview")).toHaveLength(1);
      // Switching keeps files the edition doesn't list.
      expect(screen.getByText("From Other Editions")).toBeTruthy();

      await fireEvent.press(screen.getByText("Play"));
      expect(queuedIds()).toEqual([
        paranoid.id,
        airbag.id,
        alien.id,
        "rec-4",
        bonus.id,
      ]);
    });

    it("adds a missing song to a playlist under the album's artist, not its own credit", async () => {
      mockCanAddToPlaylist = true;
      mockGetReleaseGroupTracks.mockImplementation(
        async (_mbid: string, release?: string) =>
          release === "rel-cx"
            ? [
                {
                  id: "rec-4",
                  title: "Lull",
                  trackNumber: 1,
                  discNumber: 1,
                  length: null,
                  popular: false,
                  credits: [
                    { name: "Radiohead", mbid: "rh", joinPhrase: " & " },
                    { name: "Guest", mbid: "g", joinPhrase: "" },
                  ],
                },
              ]
            : [],
      );
      await previewCollectorsEdition();

      await fireEvent.press(screen.getByLabelText("More actions for Lull"));
      await fireEvent.press(await screen.findByText("Add to Playlist"));
      await waitFor(() =>
        expect(mockOpenAddToPlaylist).toHaveBeenCalledWith({
          artistName: "Radiohead",
          trackName: "Lull",
          albumName: "In Rainbows",
          artistMbid: "artist-mb",
        }),
      );
    });

    it("offers no switch without permission to edit album details", async () => {
      mockHasPermission.mockImplementation(
        (name) => name !== "editAlbumMetadata",
      );
      await previewCollectorsEdition();

      expect(screen.queryByText("Use This Edition")).toBeNull();
    });

    it("switches the Library album to the previewed edition", async () => {
      await previewCollectorsEdition();
      mockGetAlbumEditions.mockResolvedValue({ editions, library: "rel-cx" });

      await fireEvent.press(screen.getByText("Use This Edition"));

      expect(mockSetAlbumEdition).toHaveBeenCalledWith("14", "rel-cx");
      // The page now reads it as the Library's edition, so it stays on it and
      // the note goes.
      await waitFor(() =>
        expect(
          screen.queryByText("Your Library has the Standard edition."),
        ).toBeNull(),
      );
      expect(screen.getByLabelText(/^Collector's edition/)).toBeSelected();
    });
  });
});

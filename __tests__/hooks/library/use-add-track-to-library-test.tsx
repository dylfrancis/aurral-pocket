jest.mock("@/lib/api/live-socket", () => require("@/test-support/live-socket"));

jest.mock("@/lib/api/library", () => ({
  requestTrackDownload: jest.fn(),
  getActiveLibraryDownloads: jest.fn(),
}));

jest.mock("burnt", () => ({ toast: jest.fn() }));

jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(),
  notificationAsync: jest.fn(),
  ImpactFeedbackStyle: { Medium: "medium" },
  NotificationFeedbackType: { Success: "success", Error: "error" },
}));

jest.mock("@/hooks/auth/use-has-permission", () => ({
  useHasPermission: () => () => true,
}));

import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  useActiveDownloadsPoll,
  useSongAdd,
} from "@/hooks/library/use-add-track-to-library";
import { useLibraryUpdates } from "@/hooks/library/use-library-updates";
import {
  getActiveLibraryDownloads,
  requestTrackDownload,
  type ActiveLibraryDownloads,
  type TrackDownloadRequest,
  type TrackDownloadResult,
} from "@/lib/api/library";
import {
  discoverKeys,
  flowKeys,
  libraryKeys,
  searchKeys,
} from "@/lib/query-keys";
import { mockLive } from "@/test-support/live-socket";

const mockGetActive = getActiveLibraryDownloads as jest.Mock;
const mockRequest = requestTrackDownload as jest.Mock;

const KARMA_POLICE: TrackDownloadRequest = {
  artistName: "Radiohead",
  trackName: "Karma Police",
  albumName: "OK Computer",
  albumMbid: "rg-ok",
  trackMbid: "rec-karma",
};

const NOTHING: ActiveLibraryDownloads = { albums: [], artists: [], tracks: [] };

const downloading = (
  tracks: ActiveLibraryDownloads["tracks"],
  albums: string[] = [],
): ActiveLibraryDownloads => ({ albums, artists: [], tracks });

const CATALOG = searchKeys.catalog("karma");
const CHARTS = discoverKeys.trending();
const GENRE_CHART = discoverKeys.trendingGenre("132");
const NEW_RELEASES = discoverKeys.editorialPlaylist(
  "discovery",
  "new-releases",
);

let client: QueryClient;

function wrapper({ children }: { children: React.ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

beforeEach(() => {
  jest.clearAllMocks();
  // Infinity schedules no gc timer, which would hold Jest open.
  client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false, gcTime: Infinity },
    },
  });
  client.setQueryData(CATALOG, { songs: [] });
  client.setQueryData(CHARTS, { songs: null });
  client.setQueryData(GENRE_CHART, { items: [] });
  client.setQueryData(NEW_RELEASES, { tracks: [] });
  client.setQueryData(flowKeys.jobs("p1"), []);
  mockGetActive.mockResolvedValue(NOTHING);
});

let nowSpy: jest.SpyInstance | undefined;

/** Moves Date.now on, for the poll's wait to end without fake timers. */
function later(ms: number) {
  const now = Date.now() + ms;
  nowSpy?.mockRestore();
  nowSpy = jest.spyOn(Date, "now").mockReturnValue(now);
}

afterEach(() => {
  client.clear();
  jest.useRealTimers();
  nowSpy?.mockRestore();
  nowSpy = undefined;
});

describe("useSongAdd", () => {
  it("shows an added song on its way until its download has had time to land", async () => {
    const request = deferred<TrackDownloadResult>();
    mockRequest.mockReturnValue(request.promise);
    const { result } = await renderHook(() => useSongAdd(KARMA_POLICE), {
      wrapper,
    });
    await waitFor(() => expect(mockGetActive).toHaveBeenCalled());
    expect(result.current.state).toBe("idle");

    await act(async () => result.current.add());
    expect(result.current.state).toBe("sending");
    expect(mockRequest).toHaveBeenCalledWith(KARMA_POLICE);

    // Shown on its way before the read that follows the request answers.
    const listed = deferred<ActiveLibraryDownloads>();
    mockGetActive.mockReturnValue(listed.promise);
    await act(async () => request.resolve({ success: true, queued: true }));
    expect(result.current.state).toBe("downloading");

    await act(async () =>
      listed.resolve(
        downloading([
          {
            mbid: "rec-karma",
            artistName: "Radiohead",
            trackName: "Karma Police",
          },
        ]),
      ),
    );
    expect(result.current.state).toBe("downloading");
    expect(client.getQueryState(CATALOG)?.isInvalidated).toBe(false);

    mockGetActive.mockResolvedValue(NOTHING);
    await act(() =>
      client.refetchQueries({ queryKey: libraryKeys.activeDownloads() }),
    );
    // Aurral scans a finished song in only after it leaves the list.
    expect(result.current.state).toBe("downloading");
    // Search, the charts and playlist pages list the song as the Library's
    // once it lands.
    expect(client.getQueryState(CATALOG)?.isInvalidated).toBe(true);
    expect(client.getQueryState(CHARTS)?.isInvalidated).toBe(true);
    expect(client.getQueryState(GENRE_CHART)?.isInvalidated).toBe(true);
    expect(client.getQueryState(NEW_RELEASES)?.isInvalidated).toBe(true);

    // Not the Library's by the end of the wait: it failed.
    later(15_000);
    await act(() =>
      client.refetchQueries({ queryKey: libraryKeys.activeDownloads() }),
    );
    expect(result.current.state).toBe("idle");
  });

  it("doesn't take a song asked for during a read as finished", async () => {
    mockRequest.mockResolvedValue({ success: true, queued: true });
    const { result } = await renderHook(() => useSongAdd(KARMA_POLICE), {
      wrapper,
    });
    await waitFor(() => expect(mockGetActive).toHaveBeenCalled());
    const earlierRead = deferred<ActiveLibraryDownloads>();
    mockGetActive.mockReturnValueOnce(earlierRead.promise);
    void client.refetchQueries({ queryKey: libraryKeys.activeDownloads() });

    mockGetActive.mockResolvedValue(
      downloading([
        {
          mbid: "rec-karma",
          artistName: "Radiohead",
          trackName: "Karma Police",
        },
      ]),
    );
    await act(async () => result.current.add());
    await act(async () => earlierRead.resolve(NOTHING));

    expect(result.current.state).toBe("downloading");
    expect(client.getQueryState(CATALOG)?.isInvalidated).toBe(false);
  });

  it.each<[string, TrackDownloadResult]>([
    ["one the Library already has", { success: true, alreadyOwned: true }],
    ["a file Aurral reused", { success: true, reused: true }],
  ])(
    "shows %s as on its way until the wait ends",
    async (_song, requestResult) => {
      mockRequest.mockResolvedValue(requestResult);
      const { result } = await renderHook(() => useSongAdd(KARMA_POLICE), {
        wrapper,
      });
      await waitFor(() => expect(mockGetActive).toHaveBeenCalled());

      await act(async () => result.current.add());

      await waitFor(() => expect(mockRequest).toHaveBeenCalled());
      expect(result.current.state).toBe("downloading");
      later(15_000);
      await act(() =>
        client.refetchQueries({ queryKey: libraryKeys.activeDownloads() }),
      );
      expect(result.current.state).toBe("idle");
    },
  );

  it.each<[string, ActiveLibraryDownloads, string]>([
    [
      "its recording",
      downloading([{ mbid: "rec-karma", artistName: "?", trackName: "?" }]),
      "downloading",
    ],
    [
      "its artist and title, in any case",
      downloading([
        { mbid: null, artistName: "RADIOHEAD", trackName: " karma police " },
      ]),
      "downloading",
    ],
    ["its album", downloading([], ["rg-ok"]), "downloading"],
    [
      "another song only",
      downloading([
        { mbid: "rec-airbag", artistName: "Radiohead", trackName: "Airbag" },
      ]),
      "idle",
    ],
  ])("tells a song is downloading by %s", async (_by, active, expected) => {
    mockGetActive.mockResolvedValue(active);
    const { result } = await renderHook(
      () => useSongAdd(KARMA_POLICE, { albumMbid: "rg-ok" }),
      { wrapper },
    );

    await waitFor(() => expect(mockGetActive).toHaveBeenCalled());
    await waitFor(() => expect(result.current.state).toBe(expected));
  });

  it("rereads search and playlists once the scan after a moved file reports", async () => {
    mockRequest.mockResolvedValue({ success: true, reused: true });
    const { result } = await renderHook(
      () => {
        useLibraryUpdates();
        return useSongAdd(KARMA_POLICE);
      },
      { wrapper },
    );
    await act(async () => result.current.add());
    await waitFor(() => expect(mockRequest).toHaveBeenCalled());
    // Read again before the scan, which then still finds the song missing.
    client.setQueryData(CATALOG, { songs: [] });
    client.setQueryData(flowKeys.jobs("p1"), []);

    await act(async () =>
      mockLive.push({ channel: "library", type: "library_scan_completed" }),
    );

    expect(client.getQueryState(CATALOG)?.isInvalidated).toBe(true);
    expect(client.getQueryState(flowKeys.jobs("p1"))?.isInvalidated).toBe(true);
  });
});

describe("useActiveDownloadsPoll", () => {
  it("asks every 5 s while something downloads or waits to land, then stops", async () => {
    jest.useFakeTimers();
    mockGetActive.mockResolvedValue(
      downloading([{ mbid: null, artistName: "A", trackName: "B" }]),
    );
    await renderHook(() => useActiveDownloadsPoll(), { wrapper });
    await waitFor(() => expect(mockGetActive).toHaveBeenCalledTimes(1));

    mockGetActive.mockResolvedValue(NOTHING);
    await act(() => jest.advanceTimersByTimeAsync(5_000));
    expect(mockGetActive).toHaveBeenCalledTimes(2);

    // The download that left waits 15 s to land.
    await act(() => jest.advanceTimersByTimeAsync(15_000));
    expect(mockGetActive).toHaveBeenCalledTimes(5);

    await act(() => jest.advanceTimersByTimeAsync(30_000));
    expect(mockGetActive).toHaveBeenCalledTimes(5);
  });
});

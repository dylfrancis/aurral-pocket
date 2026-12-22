jest.mock("@/lib/api/library", () => ({
  getAlbumDownloadStatus: jest.fn(),
  getDownloadStatuses: jest.fn(),
}));

import { act, renderHook } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  useAlbumDownloadStatus,
  useDownloadStatuses,
} from "@/hooks/library/use-download-statuses";
import { ApiError } from "@/lib/api/client";
import { getAlbumDownloadStatus, getDownloadStatuses } from "@/lib/api/library";
import type { Album } from "@/lib/types/library";

const mockGetDownloadStatuses = getDownloadStatuses as jest.Mock;
const mockGetAlbumDownloadStatus = getAlbumDownloadStatus as jest.Mock;

const wantedAurralAlbum: Album = {
  id: "7",
  canonicalId: "7",
  managed: true,
  artistId: "3",
  artistName: "Artist",
  mbid: "rg-7",
  albumName: "Album",
  title: "Album",
  releaseDate: "2026-01-01",
  monitored: true,
  statistics: { trackCount: 10, sizeOnDisk: 0, percentOfTracks: 0 },
};

let client: QueryClient;

beforeEach(() => {
  jest.useFakeTimers();
  mockGetDownloadStatuses.mockReset();
  mockGetAlbumDownloadStatus.mockReset();
  // Infinity schedules no gc timer, which would hold Jest open.
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
});

afterEach(() => {
  client.clear();
  jest.useRealTimers();
});

describe("useDownloadStatuses", () => {
  it("polls an Aurral album while it is queued and stops once it is cancelled", async () => {
    mockGetDownloadStatuses
      .mockResolvedValueOnce({ "7": { status: "queued" } })
      .mockResolvedValue({ "7": { status: "cancelled" } });
    // The status route leaves out albums Aurral doesn't manage.
    const unmanagedAlbum = {
      ...wantedAurralAlbum,
      id: "8",
      canonicalId: "8",
      managed: false,
    };

    await renderHook(
      () => useDownloadStatuses([wantedAurralAlbum, unmanagedAlbum]),
      {
        wrapper: ({ children }) => (
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        ),
      },
    );
    expect(mockGetDownloadStatuses).toHaveBeenCalledWith(["7"]);

    await act(async () => {
      jest.advanceTimersByTime(15_000);
    });
    expect(mockGetDownloadStatuses).toHaveBeenCalledTimes(2);

    await act(async () => {
      jest.advanceTimersByTime(60_000);
    });
    expect(mockGetDownloadStatuses).toHaveBeenCalledTimes(2);
  });
});

describe("useAlbumDownloadStatus", () => {
  it("forgets the download and stops polling once the album leaves the Library", async () => {
    mockGetAlbumDownloadStatus
      .mockResolvedValueOnce({ status: "downloading", canCancel: true })
      .mockRejectedValue(new ApiError(404, "Album was not found"));

    const { result } = await renderHook(
      () => useAlbumDownloadStatus(wantedAurralAlbum, 5_000),
      {
        wrapper: ({ children }) => (
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        ),
      },
    );
    expect(mockGetAlbumDownloadStatus).toHaveBeenCalledWith("7");
    expect(result.current).toEqual({ status: "downloading", canCancel: true });

    await act(async () => {
      jest.advanceTimersByTime(5_000);
    });
    expect(result.current).toBeUndefined();

    await act(async () => {
      jest.advanceTimersByTime(60_000);
    });
    expect(mockGetAlbumDownloadStatus).toHaveBeenCalledTimes(2);
  });
});

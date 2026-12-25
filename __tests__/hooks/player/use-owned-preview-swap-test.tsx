const mockCurrent = jest.fn();
jest.mock("@/lib/player/player", () => ({
  playOwnedCopy: jest.fn(() => Promise.resolve()),
  useCurrentTrack: () => mockCurrent(),
}));

let mockOffline = false;
jest.mock("@/lib/offline/network", () => ({
  ...jest.requireActual("@/lib/offline/network"),
  useIsOffline: () => mockOffline,
}));

jest.mock("@/lib/api/library", () => ({
  ...jest.requireActual("@/lib/api/library"),
  getOwnedTrack: jest.fn(),
}));

import { act, renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { invalidateLibraryIndex } from "@/hooks/library/library-lists";
import { useOwnedPreviewSwap } from "@/hooks/player/use-owned-preview-swap";
import { getOwnedTrack } from "@/lib/api/library";
import { playOwnedCopy } from "@/lib/player/player";

const mockGetOwnedTrack = getOwnedTrack as jest.Mock;
const PREVIEW = {
  id: "dz-1",
  queueId: "dz-1#2",
  title: "Idioteque",
  artist: "Radiohead",
  album: "Kid A",
  duration: 309,
  isPreview: true,
  trackMbid: "rec-1",
  albumMbid: "rg-1",
  artistMbid: "mb-radiohead",
};
const OWNED = { id: "900", title: "Idioteque" };

let client: QueryClient;

beforeEach(() => {
  jest.clearAllMocks();
  mockOffline = false;
  mockCurrent.mockReturnValue(PREVIEW);
  mockGetOwnedTrack.mockResolvedValue(null);
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
});

function mount() {
  return renderHook(() => useOwnedPreviewSwap(), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
}

it("plays the Library's copy once a scan brings the song in", async () => {
  await mount();
  await waitFor(() => expect(mockGetOwnedTrack).toHaveBeenCalledTimes(1));
  expect(mockGetOwnedTrack).toHaveBeenCalledWith({
    artistName: "Radiohead",
    trackName: "Idioteque",
    albumName: "Kid A",
    albumMbid: "rg-1",
    artistMbid: "mb-radiohead",
    trackMbid: "rec-1",
    durationMs: 309_000,
  });
  expect(playOwnedCopy).not.toHaveBeenCalled();

  mockGetOwnedTrack.mockResolvedValue(OWNED);
  await act(async () => {
    await invalidateLibraryIndex(client);
  });

  await waitFor(() =>
    expect(playOwnedCopy).toHaveBeenCalledWith("dz-1#2", OWNED),
  );
});

it.each([
  {
    when: "a song in the Library plays",
    current: { ...PREVIEW, isPreview: undefined },
    offline: false,
  },
  { when: "nothing plays", current: null, offline: false },
  { when: "there's no connection", current: PREVIEW, offline: true },
])("asks nothing while $when", async ({ current, offline }) => {
  mockCurrent.mockReturnValue(current);
  mockOffline = offline;

  await mount();

  expect(mockGetOwnedTrack).not.toHaveBeenCalled();
});

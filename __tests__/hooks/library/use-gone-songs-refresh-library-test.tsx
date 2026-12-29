jest.mock("@/lib/player/player-log", () => ({ notePlayer: jest.fn() }));

let mockFail: (failed: unknown) => void = () => {};
jest.mock("@/lib/player/player", () => ({
  onSourceFailed: (listener: typeof mockFail) => {
    mockFail = listener;
    return () => {};
  },
}));

import React from "react";
import { act, renderHook } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fetch } from "expo/fetch";
import { useGoneSongsRefreshLibrary } from "@/hooks/library/use-gone-songs-refresh-library";
import { libraryKeys } from "@/lib/query-keys";

const mockFetch = fetch as jest.MockedFunction<typeof fetch>;
const LIBRARY_SONG = "/library/stream/851/1170";

let client: QueryClient;

function wrapper({ children }: { children: React.ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  mockFetch.mockReset();
  // Infinity schedules no gc timer, which would hold Jest open.
  client = new QueryClient({
    defaultOptions: { queries: { gcTime: Infinity } },
  });
  client.setQueryData(libraryKeys.tracks("851"), []);
});

afterEach(() => client.clear());

it.each([
  { when: "Aurral no longer has it", status: 404, rereads: true },
  { when: "Aurral still has it", status: 206, rereads: false },
  { when: "Aurral can't be reached", status: null, rereads: false },
  {
    when: "it's a playlist's own song",
    status: 404,
    streamPath: "/playlists/stream/9",
    rereads: false,
  },
])(
  "rereads the album's songs after one fails: $rereads when $when",
  async ({ status, streamPath = LIBRARY_SONG, rereads }) => {
    if (status === null) mockFetch.mockRejectedValue(new Error("no answer"));
    else mockFetch.mockResolvedValue({ status } as never);
    await renderHook(() => useGoneSongsRefreshLibrary(), { wrapper });

    await act(async () =>
      mockFail({ streamPath, url: `https://aurral.example/api${streamPath}` }),
    );

    expect(client.getQueryState(libraryKeys.tracks("851"))?.isInvalidated).toBe(
      rereads,
    );
  },
);

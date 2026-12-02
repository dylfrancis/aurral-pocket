jest.mock("@/lib/api/library", () => ({
  ...jest.requireActual("@/lib/api/library"),
  getLibraryFavorites: jest.fn(),
  updateLibraryFavorites: jest.fn(),
}));

import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  useIsFavoriteSong,
  useToggleFavorite,
} from "@/hooks/library/use-library-favorites";
import { getLibraryFavorites, updateLibraryFavorites } from "@/lib/api/library";

const mockFavorites = getLibraryFavorites as jest.Mock;
const mockUpdateFavorites = updateLibraryFavorites as jest.Mock;

let client: QueryClient;

beforeEach(() => {
  client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false, gcTime: 0 },
    },
  });
  mockFavorites.mockReset().mockResolvedValue({
    artists: [],
    albums: [],
    tracks: [],
    playlistSongIds: [],
  });
  mockUpdateFavorites.mockReset();
});

afterEach(() => client.clear());

describe("useIsFavoriteSong", () => {
  it("keeps a new star while another toggle holds back the reread", async () => {
    const finishFirst: ((value: unknown) => void)[] = [];
    mockUpdateFavorites.mockImplementation((ids: string[]) =>
      ids[0] === "song:first"
        ? new Promise((resolve) => finishFirst.push(resolve))
        : // The second is still in flight when the first answers.
          new Promise(() => {}),
    );
    const { result } = await renderHook(
      () => ({
        toggle: useToggleFavorite(),
        first: useIsFavoriteSong({ favorite: { kind: "song", key: "first" } }),
      }),
      {
        wrapper: ({ children }) => (
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        ),
      },
    );
    await waitFor(() => expect(result.current.first).toBe(false));

    await act(async () => {
      result.current.toggle.mutate({
        kind: "song",
        key: "first",
        starred: true,
      });
      result.current.toggle.mutate({
        kind: "song",
        key: "second",
        starred: true,
      });
    });
    await waitFor(() => expect(finishFirst).toHaveLength(1));
    await act(async () => {
      finishFirst[0]({ changedIds: [] });
    });

    expect(result.current.first).toBe(true);
  });
});

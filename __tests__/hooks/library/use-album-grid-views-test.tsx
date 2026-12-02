jest.mock("@/lib/api/library", () => ({
  getCanonicalLibraryPage: jest.fn(() =>
    Promise.resolve({
      kind: "albums",
      page: 1,
      pageSize: 100,
      total: 0,
      hasMore: false,
      artists: [],
      albums: [],
      tracks: [],
    }),
  ),
}));

jest.mock("@/contexts/auth-context", () => ({
  useAuth: () => ({ serverUrl: "http://server", token: "token" }),
}));

import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useAlbumGrid } from "@/hooks/library/use-album-grid";

// The real remembered views, which use-album-grid-test stands in for: this
// suite is about which list a choice is remembered under.
const client = new QueryClient({
  defaultOptions: { queries: { retry: false, gcTime: 0 } },
});
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

it("keeps the Recently Played tab's sort apart from the Albums list's", async () => {
  const recent = await renderHook(
    () => useAlbumGrid({ recentlyPlayed: true }),
    { wrapper },
  );
  expect(recent.result.current.sortMode).toBe("played");

  await act(() => recent.result.current.setSortMode("plays"));
  await waitFor(() => expect(recent.result.current.sortMode).toBe("plays"));

  const albums = await renderHook(() => useAlbumGrid(), { wrapper });
  expect(albums.result.current.sortMode).toBe("name-asc");
});

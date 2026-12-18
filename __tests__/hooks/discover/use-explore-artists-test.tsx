jest.mock("@/hooks/discover/use-discovery", () => ({
  useDiscovery: () => ({
    data: {
      lastUpdated: "run-1",
      recommendations: [mockArtist("Seeded", "seeded")],
      basedOn: [],
    },
    isLoading: false,
    isError: false,
    refetch: jest.fn(),
  }),
}));

jest.mock("@/lib/api/discovery-feedback", () => ({
  getDiscoveryFeedback: jest.fn(async () => []),
}));

jest.mock("@/lib/api/explore", () => ({
  getExploreArtists: jest.fn(),
}));

import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useExploreArtists } from "@/hooks/discover/use-explore-artists";
import { getExploreArtists } from "@/lib/api/explore";
import type { DiscoveryArtist } from "@/lib/types/search";

function mockArtist(name: string, id: string): DiscoveryArtist {
  return {
    id,
    name,
    matchedTags: [],
    sourceArtist: null,
    sourceArtists: [],
    supportingSeeds: [],
    discoveryTier: null,
    discoveryDepth: 1,
    firstDiscoveredAt: null,
  };
}

const mockGetExploreArtists = getExploreArtists as jest.Mock;

async function renderArtists() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useExploreArtists(), { wrapper });
}

describe("useExploreArtists", () => {
  it("stalls on a failed page, and loads it when asked again", async () => {
    mockGetExploreArtists
      .mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValueOnce({
        consumed: ["seeded"],
        recommendations: [mockArtist("Related", "related")],
      });
    const { result } = await renderArtists();
    expect(result.current.artists.map(({ name }) => name)).toEqual(["Seeded"]);

    await act(async () => result.current.loadMore());
    await waitFor(() => expect(result.current.stalled).toBe(true));
    expect(result.current.canLoadMore).toBe(true);

    await act(async () => result.current.loadMore());
    await waitFor(() =>
      expect(result.current.artists.map(({ name }) => name)).toEqual([
        "Seeded",
        "Related",
      ]),
    );
    expect(result.current.stalled).toBe(false);
    expect(mockGetExploreArtists).toHaveBeenLastCalledWith(["seeded"], 1);
  });
});

jest.mock("@/lib/api/explore", () => ({
  getCommunityPlaylists: jest.fn(async () => ({
    playlists: [],
    recommended: [],
  })),
  getExploreArtists: jest.fn(),
  getExplorePage: jest.fn(),
  getPlaylistDirectory: jest.fn(async () => []),
  searchCatalogPlaylists: jest.fn(),
}));

jest.mock("@/lib/api/search", () => ({
  getDiscovery: jest.fn(async () => ({ recommendations: [], basedOn: [] })),
  getMadeForYou: jest.fn(async () => ({
    discovery: [],
    mixes: [],
    canBridge: false,
  })),
}));

jest.mock("@/lib/api/discovery-feedback", () => ({
  getDiscoveryFeedback: jest.fn(async () => []),
}));

jest.mock("@/contexts/auth-context", () => ({
  useAuth: () => ({ serverUrl: null, token: null }),
}));

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn() }),
}));

// Its shimmer needs Reanimated's native side.
jest.mock("@/components/ui/Skeleton", () => ({ Skeleton: () => null }));

import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { ExploreTab } from "@/components/discover/ExploreTab";
import { getExplorePage, searchCatalogPlaylists } from "@/lib/api/explore";
import { discoverKeys } from "@/lib/query-keys";
import {
  clearQueries,
  explorePage,
  playlist,
  renderWithQueries,
} from "@/test-support/explore";

const mockGetPage = getExplorePage as jest.Mock;
const mockSearch = searchCatalogPlaylists as jest.Mock;

const HOME = explorePage({
  sections: [
    {
      id: "fresh",
      name: "Fresh This Week",
      total: 1,
      playlists: [playlist("New Wave Now")],
    },
  ],
});

beforeEach(() => {
  mockGetPage.mockReset().mockResolvedValue(HOME);
  mockSearch.mockReset();
});

afterEach(clearQueries);

const type = (text: string) =>
  fireEvent.changeText(
    screen.getByPlaceholderText("Moods, scenes, labels and genres"),
    text,
  );

describe("ExploreTab", () => {
  it("offers Try Again when the page doesn't load", async () => {
    mockGetPage.mockReset().mockRejectedValueOnce(new Error("502"));
    mockGetPage.mockResolvedValue(HOME);
    await renderWithQueries(<ExploreTab />);
    expect(await screen.findByText("Couldn’t load playlists")).toBeTruthy();

    await fireEvent.press(screen.getByText("Try Again"));

    expect(await screen.findByText("Fresh This Week")).toBeTruthy();
    expect(screen.queryByText("Couldn’t load playlists")).toBeNull();
  });

  it("keeps the loaded page when a refresh fails", async () => {
    const client = await renderWithQueries(<ExploreTab />);
    await screen.findByText("Fresh This Week");
    mockGetPage.mockRejectedValue(new Error("502"));

    await act(() =>
      client.invalidateQueries({ queryKey: discoverKeys.exploreAll() }),
    );

    expect(client.getQueryState(discoverKeys.explore())?.status).toBe("error");
    expect(screen.getByText("Fresh This Week")).toBeTruthy();
    expect(screen.queryByText("Couldn’t load playlists")).toBeNull();
  });

  it("says when the server has no playlists", async () => {
    mockGetPage.mockResolvedValue(null);
    await renderWithQueries(<ExploreTab />);

    expect(await screen.findByText("No playlists on this server")).toBeTruthy();
  });

  it("says when a playlist search fails, and searches again", async () => {
    mockSearch.mockRejectedValueOnce(new Error("502")).mockResolvedValue([
      {
        source: "discovery",
        id: "late-jazz",
        name: "Late Night Jazz",
        trackCount: 40,
        coverUrl: null,
      },
    ]);
    await renderWithQueries(<ExploreTab />);
    await screen.findByText("Fresh This Week");

    await type("jazz");
    expect(await screen.findByText("Couldn’t search playlists")).toBeTruthy();
    await fireEvent.press(screen.getByText("Try Again"));

    expect(await screen.findByText("Late Night Jazz")).toBeTruthy();
    expect(screen.queryByText("Couldn’t search playlists")).toBeNull();
  });

  it("drops a search's playlists once one letter is left", async () => {
    mockSearch.mockResolvedValue([
      {
        source: "discovery",
        id: "late-jazz",
        name: "Late Night Jazz",
        trackCount: 40,
        coverUrl: null,
      },
    ]);
    await renderWithQueries(<ExploreTab />);
    await screen.findByText("Fresh This Week");
    await type("jazz");
    await screen.findByText("Late Night Jazz");

    await type("j");

    await waitFor(() =>
      expect(screen.queryByText("Late Night Jazz")).toBeNull(),
    );
    expect(mockSearch).toHaveBeenCalledTimes(1);
  });
});

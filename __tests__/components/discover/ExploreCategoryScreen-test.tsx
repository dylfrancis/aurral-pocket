jest.mock("@/lib/api/explore", () => ({
  getCommunityPlaylists: jest.fn(),
  getExplorePage: jest.fn(),
}));

jest.mock("@/lib/api/search", () => ({
  getMadeForYou: jest.fn(async () => ({
    discovery: [],
    mixes: [],
    canBridge: false,
  })),
}));

let mockCategory: string;
const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ category: mockCategory }),
  useNavigation: () => ({ setOptions: jest.fn() }),
  useRouter: () => ({ push: mockPush }),
}));

// Its shimmer needs Reanimated's native side.
jest.mock("@/components/ui/Skeleton", () => ({ Skeleton: () => null }));

import { act, fireEvent, screen } from "@testing-library/react-native";
import { ExploreCategoryScreen } from "@/components/discover/ExploreCategoryScreen";
import { getCommunityPlaylists, getExplorePage } from "@/lib/api/explore";
import { discoverKeys } from "@/lib/query-keys";
import {
  clearQueries,
  explorePage,
  playlist,
  renderWithQueries,
} from "@/test-support/explore";

const mockGetPage = getExplorePage as jest.Mock;
const mockGetCommunity = getCommunityPlaylists as jest.Mock;

const ROCK = explorePage({
  genre: "rock",
  sections: [
    { id: "new", name: "New Rock", total: 1, playlists: [playlist("Loud")] },
  ],
});

beforeEach(() => {
  mockPush.mockClear();
  mockCategory = "genre-rock";
  mockGetPage.mockReset().mockResolvedValue(ROCK);
  mockGetCommunity.mockReset().mockResolvedValue({
    playlists: [],
    recommended: [],
  });
});

afterEach(clearQueries);

describe("a genre's page", () => {
  it("offers Try Again when it doesn't load", async () => {
    mockGetPage.mockReset().mockRejectedValueOnce(new Error("502"));
    mockGetPage.mockResolvedValue(ROCK);
    await renderWithQueries(<ExploreCategoryScreen />);
    expect(await screen.findByText("Couldn’t load Explore")).toBeTruthy();

    await fireEvent.press(screen.getByText("Try Again"));

    expect(await screen.findByText("New Rock")).toBeTruthy();
  });

  it("stays when a refresh fails", async () => {
    const client = await renderWithQueries(<ExploreCategoryScreen />);
    await screen.findByText("New Rock");
    mockGetPage.mockRejectedValue(new Error("502"));

    await act(() =>
      client.invalidateQueries({ queryKey: discoverKeys.exploreAll() }),
    );

    expect(
      client.getQueryState(discoverKeys.explore("genre-rock"))?.status,
    ).toBe("error");
    expect(screen.getByText("New Rock")).toBeTruthy();
    expect(screen.queryByText("Couldn’t load Explore")).toBeNull();
  });

  it("says when the server has no playlists for it", async () => {
    mockGetPage.mockResolvedValue(null);
    await renderWithQueries(<ExploreCategoryScreen />);

    expect(await screen.findByText("No playlists here right now")).toBeTruthy();
  });
});

describe("the Playlists page", () => {
  beforeEach(() => {
    mockCategory = "playlists";
  });

  it("leaves Playlist Picks out of the rows below, with the whole row in View All", async () => {
    mockGetPage.mockResolvedValue(
      explorePage({
        sections: [
          {
            id: "fresh",
            name: "Fresh This Week",
            total: 3,
            playlists: ["One", "Two", "Three"].map((id) => playlist(id)),
          },
        ],
      }),
    );
    await renderWithQueries(<ExploreCategoryScreen />);

    // The picks are each row's first two.
    expect(await screen.findByText("Playlist Picks")).toBeTruthy();
    expect(screen.getAllByText("One")).toHaveLength(1);
    expect(screen.getAllByText("Two")).toHaveLength(1);
    expect(screen.getAllByText("Three")).toHaveLength(1);

    await fireEvent.press(screen.getByText("View All"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/explore-playlists",
      params: { name: "Fresh This Week", category: "home", section: "fresh" },
    });
  });

  it("has no Playlist Picks row when there are none to pick", async () => {
    mockGetPage.mockResolvedValue(explorePage());
    mockGetCommunity.mockResolvedValue({
      playlists: [playlist("Fan Favorites", { provider: "community" })],
      recommended: [],
    });
    await renderWithQueries(<ExploreCategoryScreen />);

    expect(await screen.findByText("From the Community")).toBeTruthy();
    expect(screen.queryByText("Playlist Picks")).toBeNull();
  });
});

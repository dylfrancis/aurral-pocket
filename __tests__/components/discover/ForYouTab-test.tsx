jest.mock("@/lib/api/explore", () => ({
  getCommunityPlaylists: jest.fn(async () => ({
    playlists: [],
    recommended: [],
  })),
  getExploreArtists: jest.fn(),
  getExplorePage: jest.fn(async () => null),
}));

jest.mock("@/lib/api/search", () => ({
  getDiscovery: jest.fn(),
  getMadeForYou: jest.fn(),
}));

jest.mock("@/lib/api/discovery-feedback", () => ({
  getDiscoveryFeedback: jest.fn(async () => []),
}));

jest.mock("@/contexts/auth-context", () => ({
  useAuth: () => ({ serverUrl: null, token: null }),
}));

const mockNavigate = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), navigate: mockNavigate }),
}));

// These rows have suites of their own.
jest.mock("@/components/discover/BridgeSongsSheet", () => ({
  BridgeSongsSheet: () => null,
}));
jest.mock("@/components/discover/RecentReleasesSection", () => ({
  RecentReleasesSection: () => null,
}));
jest.mock("@/components/discover/ShowsNearYouSection", () => ({
  ShowsNearYouSection: () => null,
}));
jest.mock("@/components/discover/StartWithASongSection", () => ({
  StartWithASongSection: () => null,
}));
jest.mock("@/components/library/LibraryAlbumRail", () => ({
  LibraryAlbumRail: () => null,
}));

jest.mock("@/components/library/CoverArtImage", () => ({
  CoverArtImage: () => null,
}));

// Its shimmer needs Reanimated's native side.
jest.mock("@/components/ui/Skeleton", () => ({ Skeleton: () => null }));

import { fireEvent, screen } from "@testing-library/react-native";
import { ForYouTab } from "@/components/discover/ForYouTab";
import { getExploreArtists } from "@/lib/api/explore";
import { getDiscovery, getMadeForYou } from "@/lib/api/search";
import {
  artists,
  clearQueries,
  discovery,
  playlist,
  renderWithQueries,
} from "@/test-support/explore";

const mockGetDiscovery = getDiscovery as jest.Mock;
const mockGetMadeForYou = getMadeForYou as jest.Mock;
const mockGetRelated = getExploreArtists as jest.Mock;

const renderTab = () =>
  renderWithQueries(<ForYouTab onShowNewReleases={jest.fn()} />);

beforeEach(() => {
  mockNavigate.mockClear();
  // Enough for the three artist rows.
  mockGetDiscovery.mockReset().mockResolvedValue(discovery(artists(36)));
  mockGetMadeForYou
    .mockReset()
    .mockResolvedValue({ discovery: [], mixes: [], canBridge: false });
  mockGetRelated.mockReset();
});

afterEach(clearQueries);

describe("ForYouTab", () => {
  it("offers Try Again when the recommendations don't load", async () => {
    mockGetDiscovery.mockRejectedValueOnce(new Error("502"));
    await renderTab();
    expect(
      await screen.findByText("Couldn’t Load Recommendations"),
    ).toBeTruthy();

    await fireEvent.press(screen.getByText("Try Again"));

    expect(await screen.findByText("Recommended Artists")).toBeTruthy();
    expect(screen.queryByText("Couldn’t Load Recommendations")).toBeNull();
  });

  it("suggests a search, not a retry, when there are no recommendations yet", async () => {
    mockGetDiscovery.mockResolvedValue(discovery([]));
    await renderTab();
    expect(await screen.findByText("Find Artists You Love")).toBeTruthy();
    expect(screen.queryByText("Try Again")).toBeNull();

    await fireEvent.press(screen.getByText("Search Artists"));

    expect(mockNavigate).toHaveBeenCalledWith("/(app)/(tabs)/(search)");
  });

  it("offers Try Again in Keep Exploring when no related artists load", async () => {
    mockGetDiscovery.mockResolvedValue(discovery(artists(5)));
    mockGetRelated
      .mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValue({
        consumed: artists(40).map(({ id }) => id),
        recommendations: artists(31, 6),
      });
    await renderTab();
    expect(await screen.findByText("Couldn’t load more artists")).toBeTruthy();
    expect(screen.getByText("Artist 5")).toBeTruthy();
    expect(mockGetRelated).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByText("Try Again"));

    expect(await screen.findByText("Artist 36")).toBeTruthy();
    expect(screen.queryByText("Couldn’t load more artists")).toBeNull();
  });

  it("offers Try Again in From Your Library when the mixes don't load", async () => {
    mockGetMadeForYou
      .mockRejectedValueOnce(new Error("502"))
      .mockResolvedValue({
        discovery: [],
        mixes: [playlist("On Repeat", { provider: "mix" })],
        canBridge: false,
      });
    await renderTab();
    expect(await screen.findByText("From Your Library")).toBeTruthy();

    await fireEvent.press(screen.getByText("Try Again"));

    expect(await screen.findByText("On Repeat")).toBeTruthy();
    expect(screen.queryByText("Try Again")).toBeNull();
  });
});

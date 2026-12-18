jest.mock("@/lib/api/explore", () => ({ getExploreArtists: jest.fn() }));

jest.mock("@/lib/api/search", () => ({ getDiscovery: jest.fn() }));

jest.mock("@/lib/api/discovery-feedback", () => ({
  getDiscoveryFeedback: jest.fn(async () => []),
}));

jest.mock("@/contexts/auth-context", () => ({
  useAuth: () => ({ serverUrl: null, token: null }),
}));

jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn() }),
}));

jest.mock("@/components/library/CoverArtImage", () => ({
  CoverArtImage: () => null,
}));

// Its shimmer needs Reanimated's native side.
jest.mock("@/components/ui/Skeleton", () => ({ Skeleton: () => null }));

import { fireEvent, screen } from "@testing-library/react-native";
import { KeepExploringScreen } from "@/components/discover/KeepExploringScreen";
import { getExploreArtists } from "@/lib/api/explore";
import { getDiscovery } from "@/lib/api/search";
import {
  artists,
  clearQueries,
  discovery,
  renderWithQueries,
} from "@/test-support/explore";

const mockGetDiscovery = getDiscovery as jest.Mock;
const mockGetRelated = getExploreArtists as jest.Mock;

/** A page of related artists that uses up every seed, so it's the last. */
const lastPage = (count: number, from: number) => ({
  consumed: artists(from + count).map(({ id }) => id),
  recommendations: artists(count, from),
});

beforeEach(() => {
  mockGetDiscovery.mockReset();
  mockGetRelated.mockReset();
});

afterEach(clearQueries);

// The page starts at the 25th artist; For You shows the ones before it.
describe("KeepExploringScreen", () => {
  it("offers Try Again when the recommendations don't load", async () => {
    mockGetDiscovery
      .mockRejectedValueOnce(new Error("502"))
      .mockResolvedValue(discovery(artists(30)));
    mockGetRelated.mockResolvedValue(lastPage(1, 31));
    await renderWithQueries(<KeepExploringScreen />);
    expect(await screen.findByText("Couldn’t load artists")).toBeTruthy();
    expect(screen.queryByText("No more artists right now")).toBeNull();

    await fireEvent.press(screen.getByText("Try Again"));

    expect(await screen.findByText("Artist 25")).toBeTruthy();
    expect(screen.queryByText("Artist 24")).toBeNull();
  });

  it("offers Try Again when no related artists load and none are shown", async () => {
    mockGetDiscovery.mockResolvedValue(discovery(artists(3)));
    mockGetRelated
      .mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValue(lastPage(30, 4));
    await renderWithQueries(<KeepExploringScreen />);
    expect(await screen.findByText("Couldn’t load more artists")).toBeTruthy();
    expect(mockGetRelated).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByText("Try Again"));

    expect(await screen.findByText("Artist 25")).toBeTruthy();
  });

  it("keeps the artists shown when more don't load, with a way to go on", async () => {
    mockGetDiscovery.mockResolvedValue(discovery(artists(26)));
    mockGetRelated
      .mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValue(lastPage(1, 27));
    await renderWithQueries(<KeepExploringScreen />);
    const goOn = await screen.findByText("Keep Exploring");
    expect(screen.getByText("Artist 26")).toBeTruthy();

    await fireEvent.press(goOn);

    expect(await screen.findByText("Artist 27")).toBeTruthy();
    expect(screen.queryByText("Keep Exploring")).toBeNull();
  });

  it("says there are no more when nothing failed", async () => {
    mockGetDiscovery.mockResolvedValue(discovery([]));
    await renderWithQueries(<KeepExploringScreen />);

    expect(await screen.findByText("No more artists right now")).toBeTruthy();
    expect(screen.queryByText("Try Again")).toBeNull();
  });
});

jest.mock("@/lib/api/explore", () => ({
  getCommunityPlaylists: jest.fn(),
  getExplorePage: jest.fn(),
}));

jest.mock("@/lib/api/search", () => ({ getMadeForYou: jest.fn() }));

let mockParams: Record<string, string>;
jest.mock("expo-router", () => {
  const { TextInput } = jest.requireActual("react-native");
  return {
    Stack: {
      SearchBar: ({
        onChangeText,
      }: {
        onChangeText: (event: object) => void;
      }) => (
        <TextInput
          placeholder="Search"
          onChangeText={(text: string) =>
            onChangeText({ nativeEvent: { text } })
          }
        />
      ),
    },
    useLocalSearchParams: () => mockParams,
    useNavigation: () => ({ setOptions: jest.fn() }),
    useRouter: () => ({ push: jest.fn() }),
  };
});

// Its shimmer needs Reanimated's native side.
jest.mock("@/components/ui/Skeleton", () => ({ Skeleton: () => null }));

import { act, fireEvent, screen } from "@testing-library/react-native";
import { ExplorePlaylistsScreen } from "@/components/discover/ExplorePlaylistsScreen";
import { getCommunityPlaylists, getExplorePage } from "@/lib/api/explore";
import { getMadeForYou } from "@/lib/api/search";
import { discoverKeys } from "@/lib/query-keys";
import {
  clearQueries,
  explorePage,
  playlist,
  renderWithQueries,
} from "@/test-support/explore";

const mockGetPage = getExplorePage as jest.Mock;
const mockGetCommunity = getCommunityPlaylists as jest.Mock;
const mockGetMadeForYou = getMadeForYou as jest.Mock;

beforeEach(() => {
  mockGetPage.mockReset().mockResolvedValue(
    explorePage({
      forYou: [playlist("Suggested")],
      sections: [
        {
          id: "new",
          name: "New Rock",
          total: 1,
          playlists: [playlist("Loud")],
        },
      ],
    }),
  );
  mockGetCommunity.mockReset().mockResolvedValue({
    playlists: [playlist("Fan Favorites", { provider: "community" })],
    recommended: [],
  });
  mockGetMadeForYou.mockReset().mockResolvedValue({
    discovery: [],
    mixes: [playlist("On Repeat", { provider: "mix" })],
    canBridge: false,
  });
});

afterEach(clearQueries);

describe("ExplorePlaylistsScreen", () => {
  it.each([
    ["a row", { category: "genre-rock", section: "new" }, mockGetPage, "Loud"],
    [
      "From the Community",
      { collection: "community" },
      mockGetCommunity,
      "Fan Favorites",
    ],
    [
      "From Your Library",
      { collection: "made-for-you" },
      mockGetMadeForYou,
      "On Repeat",
    ],
    [
      "Playlists You Might Like",
      { collection: "for-you" },
      mockGetPage,
      "Suggested",
    ],
  ])(
    "offers Try Again when %s doesn't load",
    async (_list, params, request, name) => {
      mockParams = params as Record<string, string>;
      request.mockRejectedValueOnce(new Error("502"));
      await renderWithQueries(<ExplorePlaylistsScreen />);
      expect(await screen.findByText("Couldn’t load playlists")).toBeTruthy();

      await fireEvent.press(screen.getByText("Try Again"));

      expect(await screen.findByText(name)).toBeTruthy();
    },
  );

  it("says no playlist matches, not that they didn't load, after a failed refresh", async () => {
    mockParams = { category: "genre-rock", section: "new" };
    const client = await renderWithQueries(<ExplorePlaylistsScreen />);
    await screen.findByText("Loud");
    mockGetPage.mockRejectedValue(new Error("502"));
    await act(() =>
      client.invalidateQueries({ queryKey: discoverKeys.exploreAll() }),
    );
    expect(screen.getByText("Loud")).toBeTruthy();

    await fireEvent.changeText(
      screen.getByPlaceholderText("Search"),
      "nothing like it",
    );

    expect(screen.getByText("No matching playlists")).toBeTruthy();
    expect(screen.queryByText("Couldn’t load playlists")).toBeNull();
  });
});

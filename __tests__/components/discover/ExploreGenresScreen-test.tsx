jest.mock("@/lib/api/explore", () => ({
  getExplorePage: jest.fn(async () => null),
  getPlaylistDirectory: jest.fn(),
}));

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
    useRouter: () => ({ push: jest.fn() }),
  };
});

// Its shimmer needs Reanimated's native side.
jest.mock("@/components/ui/Skeleton", () => ({ Skeleton: () => null }));

import { act, fireEvent, screen } from "@testing-library/react-native";
import { ExploreGenresScreen } from "@/components/discover/ExploreGenresScreen";
import { getPlaylistDirectory } from "@/lib/api/explore";
import { discoverKeys } from "@/lib/query-keys";
import { clearQueries, renderWithQueries } from "@/test-support/explore";

const mockGetDirectory = getPlaylistDirectory as jest.Mock;
const GENRES = [{ key: "jazz", name: "Jazz", decades: [] }];

beforeEach(() => {
  mockGetDirectory.mockReset().mockResolvedValue(GENRES);
});

afterEach(clearQueries);

describe("ExploreGenresScreen", () => {
  it("offers Try Again when the genres don't load", async () => {
    mockGetDirectory.mockRejectedValueOnce(new Error("502"));
    await renderWithQueries(<ExploreGenresScreen />);
    expect(await screen.findByText("Couldn’t load genres")).toBeTruthy();

    await fireEvent.press(screen.getByText("Try Again"));

    expect(await screen.findByText("Jazz")).toBeTruthy();
  });

  it("says no genre matches, not that they didn't load, after a failed refresh", async () => {
    const client = await renderWithQueries(<ExploreGenresScreen />);
    await screen.findByText("Jazz");
    mockGetDirectory.mockRejectedValue(new Error("502"));
    await act(() =>
      client.invalidateQueries({ queryKey: discoverKeys.playlistDirectory() }),
    );
    expect(screen.getByText("Jazz")).toBeTruthy();

    await fireEvent.changeText(screen.getByPlaceholderText("Search"), "polka");

    expect(screen.getByText("No matching genres")).toBeTruthy();
    expect(screen.queryByText("Couldn’t load genres")).toBeNull();
  });
});

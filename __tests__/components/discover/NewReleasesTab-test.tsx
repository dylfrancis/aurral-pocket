const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock("@/lib/api/search", () => ({
  getReleaseFeed: jest.fn(),
}));

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => "dark",
}));

jest.mock("@/components/library/CoverArtImage", () => ({
  CoverArtImage: () => null,
}));

jest.mock("@/components/artist/AlbumCategorySkeleton", () => ({
  AlbumCategorySkeleton: () => null,
}));

import { fireEvent, render, screen } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NewReleasesTab } from "@/components/discover/NewReleasesTab";
import { getReleaseFeed } from "@/lib/api/search";
import type { RecentReleaseAlbum, ReleaseWindow } from "@/lib/types/search";

const mockGetReleaseFeed = getReleaseFeed as jest.Mock;

const release = (
  id: string,
  overrides: Partial<RecentReleaseAlbum> = {},
): RecentReleaseAlbum => ({
  id,
  releaseGroupMbid: id,
  albumName: `Album ${id}`,
  artistName: "Artist",
  artistMbid: "artist-mbid",
  releaseDate: "2026-11-19",
  coverUrl: null,
  albumType: "Album",
  secondaryTypes: [],
  ...overrides,
});

async function renderTab() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const tab = (when: ReleaseWindow, nearEnd: boolean) => (
    <QueryClientProvider client={client}>
      <NewReleasesTab
        when={when}
        isGrid={false}
        numColumns={2}
        nearEnd={nearEnd}
      />
    </QueryClientProvider>
  );
  await render(tab("released", false));
  return {
    show: (when: ReleaseWindow, nearEnd = false) =>
      screen.rerender(tab(when, nearEnd)),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe("NewReleasesTab", () => {
  it("opens a release's page without a Library artist id", async () => {
    // A recommended artist's release carries the artist's MBID as artistId.
    mockGetReleaseFeed.mockResolvedValue({
      releases: [
        release("rg-1", {
          albumName: "Anything",
          artistId: "artist-mbid",
          secondaryTypes: ["Live"],
        }),
      ],
      hasMore: false,
    });
    await renderTab();

    await fireEvent.press(await screen.findByText("Anything"));

    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/release/[mbid]",
      params: {
        mbid: "rg-1",
        title: "Anything",
        artistName: "Artist",
        artistMbid: "artist-mbid",
        artistId: "",
        primaryType: "Album",
        secondaryTypes: "Live",
        releaseDate: "2026-11-19",
        status: "",
      },
    });
  });

  it("lists upcoming releases once Upcoming is picked", async () => {
    mockGetReleaseFeed.mockImplementation(async (when: string) => ({
      releases: [
        when === "upcoming"
          ? release("rg-next", { albumName: "Next One" })
          : release("rg-out", { albumName: "Out Now" }),
      ],
      hasMore: false,
    }));
    const { show } = await renderTab();
    expect(await screen.findByText("Out Now")).toBeTruthy();

    await show("upcoming");

    expect(await screen.findByText("Next One")).toBeTruthy();
    expect(screen.queryByText("Out Now")).toBeNull();
    expect(mockGetReleaseFeed).toHaveBeenLastCalledWith("upcoming", 0, 24);
  });

  it("loads the next page near the end, skipping a release it already shows", async () => {
    mockGetReleaseFeed
      .mockResolvedValueOnce({
        releases: [release("rg-1"), release("rg-2")],
        hasMore: true,
      })
      .mockResolvedValueOnce({
        // A metadata refresh between reads shifted rg-2 onto this page.
        releases: [release("rg-2"), release("rg-3")],
        hasMore: false,
      });
    const { show } = await renderTab();
    await screen.findByText("Album rg-1");
    expect(mockGetReleaseFeed).toHaveBeenCalledTimes(1);

    await show("released", true);

    expect(await screen.findByText("Album rg-3")).toBeTruthy();
    expect(mockGetReleaseFeed).toHaveBeenLastCalledWith("released", 2, 24);
    expect(screen.getAllByText("Album rg-2")).toHaveLength(1);
    // The last page said there are no more, though the page is still near
    // its end.
    expect(mockGetReleaseFeed).toHaveBeenCalledTimes(2);
  });

  it("offers Try Again when the first page fails", async () => {
    mockGetReleaseFeed
      .mockRejectedValueOnce(new Error("502"))
      .mockResolvedValueOnce({ releases: [release("rg-1")], hasMore: false });
    await renderTab();
    expect(await screen.findByText("Couldn’t load releases")).toBeTruthy();

    await fireEvent.press(screen.getByText("Try Again"));

    expect(await screen.findByText("Album rg-1")).toBeTruthy();
  });

  it("offers Try Again when the next page fails, without retrying alone", async () => {
    mockGetReleaseFeed
      .mockResolvedValueOnce({ releases: [release("rg-1")], hasMore: true })
      .mockRejectedValueOnce(new Error("502"))
      .mockResolvedValueOnce({ releases: [release("rg-2")], hasMore: false });
    const { show } = await renderTab();
    await screen.findByText("Album rg-1");

    await show("released", true);

    expect(await screen.findByText("Couldn’t load more releases")).toBeTruthy();
    expect(mockGetReleaseFeed).toHaveBeenCalledTimes(2);

    await fireEvent.press(screen.getByText("Try Again"));

    expect(await screen.findByText("Album rg-2")).toBeTruthy();
    expect(mockGetReleaseFeed).toHaveBeenCalledTimes(3);
  });
});

let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  ...require("@/test-support/expo-router-stack"),
  useRouter: () => ({ push: jest.fn() }),
  useLocalSearchParams: () => mockParams,
}));
jest.mock("@shopify/flash-list", () => {
  const { FlatList } = require("react-native");
  return { FlashList: FlatList };
});
jest.mock("@/components/library/CoverArtImage", () => ({
  CoverArtImage: () => null,
}));
jest.mock("@/hooks/library/use-download-statuses", () => ({
  useDownloadStatuses: () => ({ data: undefined }),
}));

let mockLibraryAlbums: Album[] = [];
let mockReleases: ReleaseGroup[] = [];
jest.mock("@/hooks/library/use-library-albums", () => ({
  useLibraryAlbums: () => ({
    data: mockLibraryAlbums,
    isLoading: false,
    refetch: jest.fn(),
  }),
}));
jest.mock("@/hooks/library/use-artist-details", () => ({
  useArtistDetails: () => ({
    data: { "release-groups": mockReleases },
    isLoading: false,
  }),
}));

import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AlbumsGridScreen } from "@/components/artist/AlbumsGridScreen";
import { ReleasesGridScreen } from "@/components/artist/ReleasesGridScreen";
import type {
  Album,
  PrimaryReleaseType,
  ReleaseGroup,
} from "@/lib/types/library";

function release(title: string, type: PrimaryReleaseType): ReleaseGroup {
  return {
    id: title,
    title,
    "first-release-date": "2020-01-01",
    "primary-type": type,
    "secondary-types": [],
  };
}

function album(albumName: string, albumType: PrimaryReleaseType): Album {
  return {
    id: albumName,
    artistId: "7",
    artistName: "Radiohead",
    mbid: `mbid-${albumName}`,
    albumName,
    title: albumName,
    releaseDate: "2020-01-01",
    monitored: true,
    albumType,
    secondaryTypes: [],
    statistics: {
      trackCount: 4,
      trackFileCount: 4,
      sizeOnDisk: 1,
      percentOfTracks: 100,
    },
  };
}

function openRow(section: string) {
  mockParams = { artistMbid: "artist-mb", artistName: "Radiohead", section };
}

async function pick(label: string) {
  await act(async () => {
    fireEvent.press(screen.getByLabelText(label));
  });
}

const shown = (titles: RegExp) =>
  screen.queryAllByText(titles).map((text) => text.props.children);

beforeEach(() => {
  mockLibraryAlbums = [];
  mockReleases = [];
});

describe("the Singles & EPs full list's Type filter", () => {
  it("narrows the releases not in the Library to singles or EPs", async () => {
    openRow("singles-eps");
    mockReleases = [
      release("Lead Single", "Single"),
      release("Early EP", "EP"),
    ];
    await render(<ReleasesGridScreen />);
    expect(shown(/^(Lead Single|Early EP)$/)).toHaveLength(2);

    await pick("EPs");
    expect(shown(/^(Lead Single|Early EP)$/)).toEqual(["Early EP"]);

    await pick("Singles");
    expect(shown(/^(Lead Single|Early EP)$/)).toEqual(["Lead Single"]);

    await pick("Singles & EPs");
    expect(shown(/^(Lead Single|Early EP)$/)).toHaveLength(2);
  });

  it("narrows the Library's own singles and EPs", async () => {
    openRow("singles-eps");
    mockLibraryAlbums = [
      album("Lead Single", "Single"),
      album("Early EP", "EP"),
    ];
    await render(<AlbumsGridScreen />);

    await pick("Singles");

    expect(shown(/^(Lead Single|Early EP)$/)).toEqual(["Lead Single"]);
  });

  it.each([
    [
      "Albums",
      "albums",
      [release("Studio", "Album"), release("Lead", "Single")],
    ],
    [
      "Singles & EPs holding only EPs",
      "singles-eps",
      [release("Early EP", "EP")],
    ],
  ])("isn't offered on %s", async (_, section, releases) => {
    openRow(section);
    mockReleases = releases;
    await render(<ReleasesGridScreen />);

    expect(screen.queryByLabelText("EPs")).toBeNull();
    expect(screen.queryByLabelText("Singles")).toBeNull();
  });
});

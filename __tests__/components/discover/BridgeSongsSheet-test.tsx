jest.mock("@/lib/api/explore", () => ({
  bridgeSongs: jest.fn(),
  searchBridgeSongs: jest.fn(),
}));

jest.mock("@/lib/api/flow", () => ({
  ...jest.requireActual("@/lib/api/flow"),
  createSharedPlaylist: jest.fn(),
}));

let mockAccessPlaylists: boolean;
jest.mock("@/contexts/auth-context", () => ({
  useAuth: () => ({
    user: {
      role: "user",
      permissions: { accessPlaylists: mockAccessPlaylists },
    },
  }),
}));

const mockStartQueue = jest.fn();
jest.mock("@/hooks/player/use-start-queue", () => ({
  useStartQueue: () => mockStartQueue,
}));

jest.mock("@/components/library/CoverArtImage", () => ({
  CoverArtImage: () => null,
}));

import * as Burnt from "burnt";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { BridgeSongsSheet } from "@/components/discover/BridgeSongsSheet";
import { bridgeSongs, searchBridgeSongs } from "@/lib/api/explore";
import { createSharedPlaylist } from "@/lib/api/flow";
import type { LibraryQueueTrack } from "@/lib/types/library";
import { clearQueries, renderWithQueries } from "@/test-support/explore";

const mockBridge = bridgeSongs as jest.Mock;
const mockSearch = searchBridgeSongs as jest.Mock;
const mockCreate = createSharedPlaylist as jest.Mock;

const song = (id: number, title: string): LibraryQueueTrack => ({
  id: String(id),
  title,
  artist: "Artist",
  album: "Album",
  streamPath: `/library/stream/1/${id}`,
  streamFormat: "flac",
  quality: "FLAC",
  durationMs: 200000,
  artistMbid: null,
  albumMbid: null,
  trackMbid: null,
  libraryTrackId: id,
  libraryAlbumId: 1,
  libraryArtistId: null,
  artworkUrl: null,
  artworkSource: "album",
});

const FIRST = song(1, "First");
const LAST = song(5, "Last");
const MIX = [
  FIRST,
  song(2, "Bridge A"),
  song(3, "Bridge B"),
  song(4, "Bridge C"),
  LAST,
];

const onDismiss = jest.fn();
const openSheet = () =>
  renderWithQueries(<BridgeSongsSheet onDismiss={onDismiss} />);

async function chooseBoth() {
  await fireEvent.press(screen.getByLabelText("Choose a song to start with"));
  await fireEvent.press(await screen.findByText("First"));
  await fireEvent.press(screen.getByLabelText("Choose a song to end with"));
  await fireEvent.press(await screen.findByText("Last"));
}

const slider = () => screen.getByLabelText(/^Mix length/);

async function dragSlider(length: number) {
  await fireEvent(slider(), "valueChange", length);
}

async function releaseSlider(length: number) {
  await dragSlider(length);
  await fireEvent(slider(), "slidingComplete", length);
}

/** A mix of `length` songs between the two picked. */
const mixOf = (length: number) => [
  FIRST,
  ...Array.from({ length: length - 2 }, (_, i) =>
    song(100 + i, `Middle ${i + 1}`),
  ),
  LAST,
];

beforeEach(() => {
  jest.clearAllMocks();
  mockAccessPlaylists = true;
  mockSearch.mockReset().mockResolvedValue([FIRST, LAST]);
  mockBridge.mockReset().mockResolvedValue(MIX);
  mockCreate.mockReset();
  mockStartQueue.mockReset();
});

afterEach(clearQueries);

describe("choosing a song", () => {
  it("says when the songs don't load, and when none match", async () => {
    mockSearch.mockRejectedValueOnce(new Error("502")).mockResolvedValue([]);
    await openSheet();
    await fireEvent.press(screen.getByLabelText("Choose a song to start with"));
    expect(await screen.findByText("Couldn’t load songs")).toBeTruthy();

    await fireEvent.changeText(
      screen.getByPlaceholderText("Search your Library"),
      "nothing like it",
    );

    expect(await screen.findByText("No analyzed songs match")).toBeTruthy();
    expect(screen.queryByText("Couldn’t load songs")).toBeNull();
  });
});

describe("a mix", () => {
  it("offers Try Again when it can't be built", async () => {
    mockBridge.mockRejectedValueOnce(new Error("502"));
    await openSheet();
    await chooseBoth();
    expect(await screen.findByText("Couldn’t build this mix")).toBeTruthy();
    expect(screen.queryByText("Play Mix")).toBeNull();

    await fireEvent.press(screen.getByText("Try Again"));

    expect(await screen.findByText("Bridge B")).toBeTruthy();
    expect(mockBridge.mock.calls.map(([input]) => input)).toEqual([
      { from: 1, to: 5, length: 8, avoid: [] },
      { from: 1, to: 5, length: 8, avoid: [] },
    ]);
  });

  it("has nothing to play or save when Aurral finds no path", async () => {
    mockBridge.mockResolvedValue([]);
    await openSheet();
    await chooseBoth();

    expect(
      await screen.findByText(
        "Not enough matching songs. Try a shorter mix, or change either song.",
      ),
    ).toBeTruthy();
    expect(screen.queryByText("Play Mix")).toBeNull();
    expect(screen.queryByText("Save as Playlist")).toBeNull();

    await releaseSlider(5);

    expect(await screen.findByText("Not enough matching songs")).toBeTruthy();
  });

  it("says when Try Again finds the same songs", async () => {
    await openSheet();
    await chooseBoth();
    await screen.findByText("Bridge B");

    await fireEvent.press(screen.getByText("Try Again"));

    await waitFor(() =>
      expect(Burnt.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Couldn’t find a different mix for these songs",
        }),
      ),
    );
    expect(mockBridge).toHaveBeenLastCalledWith(
      { from: 1, to: 5, length: 8, avoid: [2, 3, 4] },
      expect.anything(),
    );
  });

  it("shows the songs in between without making them buttons", async () => {
    await openSheet();
    await chooseBoth();
    await screen.findByText("Bridge B");

    expect(screen.queryByRole("button", { name: /Bridge B/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Change First" })).toBeTruthy();
  });

  it("keeps the sheet open when it doesn't start, and closes once it does", async () => {
    mockStartQueue.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    await openSheet();
    await chooseBoth();

    await fireEvent.press(await screen.findByText("Play Mix"));
    expect(mockStartQueue).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Play Mix")).toBeTruthy();
    expect(onDismiss).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByText("Play Mix"));
    await waitFor(() => expect(onDismiss).toHaveBeenCalledTimes(1));
  });

  it("can't be saved by an account without playlists", async () => {
    mockAccessPlaylists = false;
    await openSheet();
    await chooseBoth();

    expect(await screen.findByText("Play Mix")).toBeTruthy();
    expect(screen.queryByText("Save as Playlist")).toBeNull();
  });

  it("says when the playlist isn't created, and keeps the mix", async () => {
    mockCreate.mockRejectedValue(new Error("Name already used"));
    await openSheet();
    await chooseBoth();
    await fireEvent.press(await screen.findByText("Save as Playlist"));

    await fireEvent.changeText(
      screen.getByPlaceholderText("Playlist name"),
      "Road Trip",
    );
    await fireEvent.press(screen.getByText("Create and Add"));

    await waitFor(() =>
      expect(Burnt.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Couldn't create playlist",
          message: "Name already used",
        }),
      ),
    );
    expect(screen.getByText("Bridge B")).toBeTruthy();
    expect(onDismiss).not.toHaveBeenCalled();
  });
});

describe("the length of a mix", () => {
  const lengths = () => mockBridge.mock.calls.map(([input]) => input.length);

  beforeEach(() => {
    mockBridge.mockImplementation(({ length }) =>
      Promise.resolve(mixOf(length)),
    );
  });

  it("starts at 8 and rebuilds when the slider is let go, not as it moves", async () => {
    await openSheet();
    await chooseBoth();
    expect(await screen.findByText("8 tracks · 26 min")).toBeTruthy();

    await dragSlider(12);
    await dragSlider(19.9999998);
    expect(screen.getByText("20 tracks")).toBeTruthy();
    expect(lengths()).toEqual([8]);

    await releaseSlider(19.9999998);

    expect(await screen.findByText("Middle 18")).toBeTruthy();
    expect(screen.getByText("20 tracks · 1 hr 6 min")).toBeTruthy();
    expect(lengths()).toEqual([8, 20]);
  });

  it("doesn't rebuild when the slider ends where it started", async () => {
    await openSheet();
    await chooseBoth();
    await screen.findByText("Middle 6");

    await dragSlider(12);
    await releaseSlider(8);

    expect(screen.getByText("8 tracks · 26 min")).toBeTruthy();
    expect(lengths()).toEqual([8]);
  });

  it("stays the same for Try Again and Swap", async () => {
    await openSheet();
    await chooseBoth();
    await screen.findByText("Middle 6");
    await releaseSlider(20);
    await screen.findByText("Middle 18");

    await fireEvent.press(screen.getByText("Try Again"));
    await fireEvent.press(screen.getByLabelText("Swap songs"));

    expect(mockBridge.mock.calls.slice(2).map(([input]) => input)).toEqual([
      {
        from: 1,
        to: 5,
        length: 20,
        avoid: Array.from({ length: 18 }, (_, i) => 100 + i),
      },
      { from: 5, to: 1, length: 20, avoid: [] },
    ]);
  });

  it("keeps the last mix up while it rebuilds, but won't play it", async () => {
    await openSheet();
    await chooseBoth();
    await screen.findByText("Middle 6");
    let finish!: (tracks: LibraryQueueTrack[]) => void;
    mockBridge.mockReturnValue(new Promise((resolve) => (finish = resolve)));

    await releaseSlider(10);

    expect(await screen.findByTestId("button-loading-indicator")).toBeTruthy();
    expect(screen.getByText("Middle 6")).toBeTruthy();
    expect(screen.queryByText("Play Mix")).toBeNull();
    await fireEvent.press(screen.getByText("Save as Playlist"));
    expect(screen.queryByPlaceholderText("Playlist name")).toBeNull();

    finish(mixOf(10));

    expect(await screen.findByText("Play Mix")).toBeTruthy();
    expect(screen.getByText("Middle 8")).toBeTruthy();
  });

  it("drops the last mix once either song changes", async () => {
    await openSheet();
    await chooseBoth();
    await screen.findByText("Middle 6");
    mockBridge.mockReturnValue(new Promise(() => {}));

    await fireEvent.press(screen.getByLabelText("Swap songs"));

    await waitFor(() => expect(screen.queryByText("Middle 6")).toBeNull());
  });
});

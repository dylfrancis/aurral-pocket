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
      { from: 1, to: 5, avoid: [] },
      { from: 1, to: 5, avoid: [] },
    ]);
  });

  it("has nothing to play or save when Aurral finds no path", async () => {
    mockBridge.mockResolvedValue([]);
    await openSheet();
    await chooseBoth();

    expect(await screen.findByText("Not enough matching songs")).toBeTruthy();
    expect(screen.queryByText("Play Mix")).toBeNull();
    expect(screen.queryByText("Save as Playlist")).toBeNull();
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
      { from: 1, to: 5, avoid: [2, 3, 4] },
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

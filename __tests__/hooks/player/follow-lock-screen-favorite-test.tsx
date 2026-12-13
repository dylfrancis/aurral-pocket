jest.mock("@/lib/api/library", () => ({
  ...jest.requireActual("@/lib/api/library"),
  getCanonicalAlbumTracks: jest.fn(),
  getLibraryFavorites: jest.fn(),
  updateLibraryFavorites: jest.fn(),
}));

// The screens and the follower share this client, as in the app.
jest.mock("@/lib/query-client", () => {
  const { QueryClient } = jest.requireActual("@tanstack/react-query");
  return {
    queryClient: new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: Infinity },
        mutations: { retry: false, gcTime: 0 },
      },
    }),
  };
});

let mockSessionChanged: (() => void) | null = null;
jest.mock("@/lib/headless-session", () => ({
  onSessionChanged: (listener: () => void) => {
    mockSessionChanged = listener;
    return () => {
      mockSessionChanged = null;
    };
  },
}));

// The facade's engine side is player-lock-screen-test's; here it records what
// the favorite was told to show, and hands the tests the track and tap
// listeners.
let mockTrack: PlayerTrack | null = null;
const mockTrackListeners = new Set<() => void>();
const mockSetStar = jest.fn();
let mockTapStar: ((press: FavoriteStar) => void) | null = null;
jest.mock("@/lib/player/player", () => ({
  trackHere: () => mockTrack,
  onTrackHere: (listener: () => void) => {
    mockTrackListeners.add(listener);
    return () => mockTrackListeners.delete(listener);
  },
  setLockScreenFavorite: (star: FavoriteStar | null) => mockSetStar(star),
  onLockScreenFavoritePress: (listener: (press: FavoriteStar) => void) => {
    mockTapStar = listener;
    return () => {
      mockTapStar = null;
    };
  },
}));

import type { ReactNode } from "react";
import { act, renderHook } from "@testing-library/react-native";
import { QueryClientProvider } from "@tanstack/react-query";
import { useToggleFavorite } from "@/hooks/library/use-library-favorites";
import { followLockScreenFavorite } from "@/hooks/player/follow-lock-screen-favorite";
import {
  getCanonicalAlbumTracks,
  getLibraryFavorites,
  updateLibraryFavorites,
} from "@/lib/api/library";
import type { FavoriteStar } from "@/lib/player/player";
import type { PlayerTrack } from "@/lib/player/track-item";
import { queryClient } from "@/lib/query-client";
import type { LibraryFavorites } from "@/lib/types/library";

const mockAlbumTracks = getCanonicalAlbumTracks as jest.Mock;
const mockFavorites = getLibraryFavorites as jest.Mock;
const mockUpdateFavorites = updateLibraryFavorites as jest.Mock;

const SONG: PlayerTrack = {
  id: "77",
  title: "Karma Police",
  artist: "Radiohead",
  album: "OK Computer",
  duration: 0,
  url: "http://server/api/library/stream/12/77?token=token",
  artwork: null,
  streamPath: "/library/stream/12/77",
  coverPath: null,
  trackMbid: null,
  artistMbid: null,
  albumMbid: null,
  favorite: { kind: "song", key: "karma-police" },
};

/** A radio track, sent without its favorite. */
const RADIO_TRACK: PlayerTrack = {
  ...SONG,
  id: "78",
  title: "Exit Music",
  url: "http://server/api/library/stream/12/78?token=token",
  streamPath: "/library/stream/12/78",
  favorite: null,
};

/** A preview clip, which has no favorite. */
const CLIP: PlayerTrack = {
  ...SONG,
  id: "preview-9",
  url: "https://preview.example/9.mp3",
  streamPath: null,
  favorite: null,
};

function favorites(identityKeys: string[]): LibraryFavorites {
  return {
    artists: [],
    albums: [],
    tracks: identityKeys.map((identityKey) => ({ identityKey }) as never),
    playlistSongIds: [],
  };
}

let stopFollowing: (() => void) | null = null;

beforeEach(() => {
  mockTrack = SONG;
  mockSetStar.mockClear();
  mockFavorites.mockReset().mockResolvedValue(favorites([]));
  mockUpdateFavorites.mockReset().mockResolvedValue({ changedIds: [] });
});

afterEach(() => {
  stopFollowing?.();
  stopFollowing = null;
  queryClient.clear();
});

/** Let reads, toggles and the follower's queued updates finish. */
async function settle() {
  await act(async () => {
    for (let turn = 0; turn < 5; turn++) {
      await new Promise((resolve) => setImmediate(resolve));
    }
  });
}

async function follow() {
  stopFollowing = followLockScreenFavorite();
  await settle();
}

async function moveTo(track: PlayerTrack | null) {
  mockTrack = track;
  for (const listener of mockTrackListeners) listener();
  await settle();
}

async function tapStar(press: FavoriteStar) {
  mockTapStar!(press);
  await settle();
}

it("fills the favorite for a favorite song and hides it for a clip", async () => {
  mockFavorites.mockResolvedValue(favorites(["karma-police"]));
  await follow();
  expect(mockSetStar).toHaveBeenLastCalledWith({
    trackId: "77",
    isFavorite: true,
  });

  await moveTo(CLIP);
  expect(mockSetStar).toHaveBeenLastCalledWith(null);
});

it("sets the favorite again when the player moves onto a copy of the song", async () => {
  mockFavorites.mockResolvedValue(favorites(["karma-police"]));
  await follow();

  // The engine draws it per queue entry, and the copy is a new one.
  await moveTo({ ...SONG, queueId: "77#2" });

  expect(mockSetStar).toHaveBeenLastCalledWith({
    trackId: "77#2",
    isFavorite: true,
  });
});

it("keeps the favorite up while a radio track's favorite is read from its album", async () => {
  let answerAlbum: (tracks: unknown[]) => void = () => {};
  mockAlbumTracks.mockReturnValue(
    new Promise((resolve) => {
      answerAlbum = resolve;
    }),
  );
  mockFavorites.mockResolvedValue(favorites(["exit-music"]));
  await follow();
  mockSetStar.mockClear();

  await moveTo(RADIO_TRACK);
  expect(mockSetStar).not.toHaveBeenCalled();

  answerAlbum([{ id: "78", identityKey: "exit-music" }]);
  await settle();
  expect(mockSetStar.mock.calls).toEqual([
    [{ trackId: "78", isFavorite: true }],
  ]);
});

it("adds the song to favorites when the favorite is filled", async () => {
  await follow();
  mockSetStar.mockClear();
  mockFavorites.mockResolvedValue(favorites(["karma-police"]));

  await tapStar({ trackId: "77", isFavorite: true });

  expect(mockUpdateFavorites).toHaveBeenCalledWith(["song:karma-police"], true);
  // Filled from the tap through the reread, with no flicker back.
  expect(mockSetStar.mock.calls).toEqual([
    [{ trackId: "77", isFavorite: true }],
  ]);
});

it("puts the favorite back when Aurral refuses the change", async () => {
  await follow();
  mockSetStar.mockClear();
  mockUpdateFavorites.mockRejectedValue(new Error("refused"));

  await tapStar({ trackId: "77", isFavorite: true });

  expect(mockSetStar).toHaveBeenLastCalledWith({
    trackId: "77",
    isFavorite: false,
  });
});

it("puts the favorite back for a tap before the favorites have loaded", async () => {
  mockFavorites.mockReturnValue(new Promise(() => {}));
  await follow();
  mockSetStar.mockClear();

  await tapStar({ trackId: "77", isFavorite: true });

  expect(mockUpdateFavorites).not.toHaveBeenCalled();
  expect(mockSetStar.mock.calls).toEqual([
    [{ trackId: "77", isFavorite: false }],
  ]);
});

it("puts the favorite back for a tap on a track the player has left", async () => {
  mockFavorites.mockResolvedValue(favorites(["karma-police"]));
  await follow();
  mockSetStar.mockClear();

  await tapStar({ trackId: "76", isFavorite: true });

  expect(mockUpdateFavorites).not.toHaveBeenCalled();
  expect(mockSetStar.mock.calls).toEqual([
    [{ trackId: "76", isFavorite: false }],
  ]);
});

it("shows a toggle made on a screen while it's still in flight", async () => {
  await follow();
  mockUpdateFavorites.mockReturnValue(new Promise(() => {}));
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result } = await renderHook(() => useToggleFavorite(), { wrapper });

  await act(async () =>
    result.current.mutate({ kind: "song", key: "karma-police", starred: true }),
  );
  await settle();

  expect(mockSetStar).toHaveBeenLastCalledWith({
    trackId: "77",
    isFavorite: true,
  });
});

it("reads the favorites again once a sign-in has cleared them", async () => {
  await follow();
  expect(mockSetStar).toHaveBeenLastCalledWith({
    trackId: "77",
    isFavorite: false,
  });

  // The auth provider clears the cache, then says the session changed.
  queryClient.clear();
  mockFavorites.mockResolvedValue(favorites(["karma-police"]));
  mockSessionChanged!();
  await settle();

  expect(mockSetStar).toHaveBeenLastCalledWith({
    trackId: "77",
    isFavorite: true,
  });
});

it("hides the favorite once the player has no track", async () => {
  await follow();

  await moveTo(null);

  expect(mockSetStar).toHaveBeenLastCalledWith(null);
  expect(mockFavorites).toHaveBeenCalledTimes(1);
});

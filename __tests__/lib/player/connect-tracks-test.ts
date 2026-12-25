jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));

import { setAuthToken, setBaseUrl } from "@/lib/api/client";
import { chartContext, editorialContext } from "@/lib/discover/editorial-queue";
import {
  albumContextOf,
  arrivingQueue,
  connectSourceOf,
  fitsInMessage,
  jsonBytes,
  playableConnectTrack,
  queueWindow,
  shownConnectTrack,
  stationOf,
  toConnectTrack,
  transferPayloadOf,
} from "@/lib/player/connect-tracks";
import {
  artistPlayerContext,
  collectionPlayerContext,
  type PlayerAlbumContext,
  type PlayerTrack,
} from "@/lib/player/track-item";
import type {
  ConnectTrack,
  ConnectTransferPayload,
} from "@/lib/types/player-connect";

const SERVER = "https://music.example";

function song(id: string, overrides: Partial<PlayerTrack> = {}): PlayerTrack {
  return {
    id,
    title: `Track ${id}`,
    artist: "Portishead",
    album: "Dummy",
    duration: 240,
    url: `${SERVER}/api/library/stream/30/${id}?token=secret`,
    artwork: null,
    streamPath: `/library/stream/30/${id}`,
    coverPath: "/api/library/artwork/album/30",
    trackMbid: `mb-${id}`,
    artistMbid: "mb-portishead",
    albumMbid: "mb-dummy",
    favorite: { kind: "song", key: `portishead:${id}` },
    ...overrides,
  };
}

function connectTrack(
  id: string,
  overrides: Partial<ConnectTrack> = {},
): ConnectTrack {
  return {
    entryId: `q${id}`,
    id,
    title: `Track ${id}`,
    artist: "Portishead",
    album: "Dummy",
    src: `/api/library/stream/30/${id}`,
    artwork: "/api/library/artwork/album/30",
    durationMs: 240_000,
    recordHistory: true,
    ...overrides,
  };
}

beforeEach(() => {
  setBaseUrl(SERVER);
  setAuthToken("secret");
});

describe("toConnectTrack", () => {
  it("sends the server's paths and never the session token", () => {
    const sent = toConnectTrack(song("81"));
    expect(sent).toMatchObject({
      entryId: "81",
      id: "81",
      src: "/api/library/stream/30/81",
      artwork: "/api/library/artwork/album/30",
      durationMs: 240_000,
      recordHistory: true,
      libraryTrackId: "81",
      libraryAlbumId: "30",
      favoriteId: "song:portishead:81",
    });
    expect(JSON.stringify(sent)).not.toContain("secret");
  });

  it("sends a clip by its path on the server, without the token", () => {
    const sent = toConnectTrack(
      song("p1", {
        streamPath: null,
        url: `${SERVER}/api/deezer/preview/9?token=secret&format=mp3`,
        coverPath: null,
        artwork: `${SERVER}/api/library/artwork/9?token=secret`,
        isPreview: true,
      }),
    );
    expect(sent).toMatchObject({
      src: "/api/deezer/preview/9?format=mp3",
      artwork: "/api/library/artwork/9",
      isPreview: true,
    });
    expect(sent?.recordHistory).toBeUndefined();
  });

  it("names the file's type as the web does, not its codec", () => {
    const typeOf = (audioFormat: string | null) =>
      toConnectTrack(song("81", { audioFormat }))?.streamFormat;
    expect(typeOf("FLAC")).toBe("flac");
    expect(typeOf("ALAC")).toBe("m4a");
    expect(typeOf("AAC")).toBe("m4a");
    expect(typeOf("MP3")).toBe("mp3");
    // The web has no name for Opus.
    expect(typeOf("Opus")).toBeNull();
    expect(typeOf(null)).toBeNull();
  });

  it("marks Autoplay's tracks as the web does", () => {
    expect(toConnectTrack(song("81", { autoplay: true }))?.queueSource).toEqual(
      { type: "autoplay", id: "autoplay", label: "Autoplay" },
    );
  });

  it("reads Library ids from a canonical stream path too", () => {
    const sent = toConnectTrack(
      song("81", { streamPath: "/library/canonical-stream/30/81" }),
    );
    expect(sent).toMatchObject({ libraryTrackId: "81", libraryAlbumId: "30" });
  });

  it("cuts a title Aurral would refuse, and leaves out a path it would", () => {
    expect(toConnectTrack(song("81", { title: "x".repeat(400) }))?.title).toBe(
      "x".repeat(300),
    );
    expect(
      toConnectTrack(song("81", { streamPath: `/${"x".repeat(1000)}` })),
    ).toBeNull();
  });
});

describe("playableConnectTrack", () => {
  it("plays another player's track with this phone's session", () => {
    const item = playableConnectTrack(
      connectTrack("81", {
        favoriteId: "song:portishead:81",
        queueSource: { type: "autoplay", id: "autoplay" },
      }),
    );
    expect(item).toMatchObject({
      id: "81",
      streamPath: "/library/stream/30/81",
      url: `${SERVER}/api/library/stream/30/81?token=secret`,
      coverPath: "/api/library/artwork/album/30",
      duration: 240,
      favorite: { kind: "song", key: "portishead:81" },
      recordHistory: true,
      autoplay: true,
    });
    expect(item?.queueId).toBeUndefined();
  });

  it("takes a path without the /api, and drops the sender's token", () => {
    const item = playableConnectTrack(
      connectTrack("81", { src: "/library/stream/30/81?token=theirs" }),
    );
    expect(item?.url).toBe(`${SERVER}/api/library/stream/30/81?token=secret`);
  });

  it("won't fetch another host's URL for another player", () => {
    expect(
      playableConnectTrack(
        connectTrack("81", { src: "https://elsewhere.example/a.mp3" }),
      ),
    ).toBeNull();
    expect(
      playableConnectTrack(
        connectTrack("81", { src: "//elsewhere.example/a.mp3" }),
      ),
    ).toBeNull();
  });

  it("plays a clip without keeping a stream path", () => {
    const item = playableConnectTrack(
      connectTrack("p1", {
        src: "/api/deezer/preview/9",
        isPreview: true,
        recordHistory: undefined,
      }),
    );
    expect(item).toMatchObject({
      streamPath: null,
      url: `${SERVER}/api/deezer/preview/9?token=secret`,
      isPreview: true,
      recordHistory: false,
    });
  });

  it("plays another host's clip from where this server finds one", () => {
    expect(
      playableConnectTrack(
        connectTrack("p1", {
          src: "https://cdn.example/clip.mp3",
          isPreview: true,
        }),
      ),
    ).toMatchObject({
      isPreview: true,
      duration: 240,
      clipPath:
        "/api/deezer/preview?artist=Portishead&track=Track%20p1&durationMs=240000",
    });
  });

  it("is null while signed out", () => {
    setAuthToken(null);
    expect(playableConnectTrack(connectTrack("81"))).toBeNull();
  });
});

describe("shownConnectTrack", () => {
  it("keeps the other player's entry id for its commands", () => {
    const item = shownConnectTrack(connectTrack("81"));
    expect(item).toMatchObject({ id: "81", queueId: "q81", url: "" });
  });

  it("names a format only where the file's type says which", () => {
    const shown = (streamFormat: string | null) =>
      shownConnectTrack(connectTrack("81", { streamFormat })).audioFormat;
    expect(shown("flac")).toBe("FLAC");
    expect(shown("mp3")).toBe("MP3");
    // ALAC or AAC, Vorbis or Opus: the Library says.
    expect(shown("m4a")).toBeNull();
    expect(shown("ogg")).toBeNull();
    expect(shown(null)).toBeNull();
  });

  it("shows another host's cover as it is", () => {
    const item = shownConnectTrack(
      connectTrack("81", { artwork: "https://covers.example/30.jpg" }),
    );
    expect(item).toMatchObject({
      coverPath: null,
      artwork: "https://covers.example/30.jpg",
    });
  });
});

describe("queueWindow", () => {
  it("sends the queue in its own order, with the shuffled order it plays in", () => {
    const [a, b, c] = [song("1"), song("2"), song("3")];
    const window = queueWindow({
      items: [b, c, a],
      original: [a, b, c],
      currentIndex: 1,
    });
    expect(window?.queue.map((track) => track.id)).toEqual(["1", "2", "3"]);
    expect(window?.playbackOrder).toEqual([1, 2, 0]);
    expect(window?.currentIndex).toBe(1);
    expect(window?.windowStart).toBe(0);
  });

  it("keeps a window around the current track of a long queue", () => {
    const items = Array.from({ length: 100 }, (_, index) => song(`${index}`));
    const window = queueWindow(
      { items, original: items, currentIndex: 50 },
      20,
    );
    expect(window?.windowStart).toBe(31);
    expect(window?.queue).toHaveLength(20);
    expect(window?.queue[window.currentIndex].id).toBe("50");
  });

  it("is null with no current track", () => {
    expect(
      queueWindow({ items: [song("1")], original: [], currentIndex: -1 }),
    ).toBeNull();
  });
});

describe("transferPayloadOf", () => {
  it("shrinks the window until it fits in a message", () => {
    const items = Array.from({ length: 1000 }, (_, index) =>
      song(`${index}`, { title: "y".repeat(250) }),
    );
    const payload = transferPayloadOf(
      { items, original: items, currentIndex: 500 },
      {
        position: 12,
        isShuffleEnabled: false,
        repeatMode: "off",
        source: null,
        autoplay: true,
      },
      fitsInMessage,
    );
    expect(payload).not.toBeNull();
    expect(fitsInMessage(payload)).toBe(true);
    expect(payload!.queue.length).toBeLessThan(1000);
    const current =
      payload!.queue[payload!.playbackOrder[payload!.currentIndex]];
    expect(current.id).toBe("500");
  });
});

describe("arrivingQueue", () => {
  function payload(
    overrides: Partial<ConnectTransferPayload> = {},
  ): ConnectTransferPayload {
    return {
      queue: [connectTrack("1"), connectTrack("2"), connectTrack("3")],
      playbackOrder: [2, 0, 1],
      currentIndex: 1,
      position: 30,
      isShuffleEnabled: true,
      repeatMode: "all",
      source: { type: "album", id: "30", label: "Dummy" },
      autoplay: true,
      ...overrides,
    };
  }

  it("plays the queue in the order it played, at its place", () => {
    const moved = arrivingQueue(payload());
    expect(moved?.items.map((item) => item.id)).toEqual(["3", "1", "2"]);
    expect(moved?.original.map((item) => item.id)).toEqual(["1", "2", "3"]);
    expect(moved?.currentIndex).toBe(1);
    expect(moved).toMatchObject({
      position: 30,
      shuffle: true,
      repeat: "all",
      play: true,
      album: { albumTitle: "Dummy" },
      station: null,
    });
  });

  it("gives a song queued twice a copy's id", () => {
    const moved = arrivingQueue(
      payload({
        queue: [connectTrack("1"), connectTrack("1", { entryId: "q9" })],
        playbackOrder: [0, 1],
        currentIndex: 1,
      }),
    );
    expect(moved?.items.map((item) => item.queueId ?? item.id)).toEqual([
      "1",
      "1#2",
    ]);
    expect(moved?.currentIndex).toBe(1);
  });

  it("leaves out what can't play here, and is null when the current can't", () => {
    const outside = connectTrack("2", { src: "https://elsewhere.example/2" });
    const moved = arrivingQueue(
      payload({
        queue: [connectTrack("1"), outside, connectTrack("3")],
        playbackOrder: [0, 1, 2],
        currentIndex: 2,
      }),
    );
    expect(moved?.items.map((item) => item.id)).toEqual(["1", "3"]);
    expect(moved?.currentIndex).toBe(1);
    expect(
      arrivingQueue(
        payload({
          queue: [outside],
          playbackOrder: [0],
          currentIndex: 0,
        }),
      ),
    ).toBeNull();
  });

  it("carries a station on", () => {
    const moved = arrivingQueue(
      payload({
        source: {
          type: "radio",
          id: "Roads",
          label: "Roads Radio",
          seed: { trackIds: ["81"] },
        },
      }),
    );
    expect(moved?.station).toEqual({
      seed: { trackIds: ["81"] },
      label: "Roads",
    });
  });
});

describe("sources", () => {
  const album = {
    albumTitle: "Dummy",
    artistName: "Portishead",
    coverPath: null,
    artworkUrl: null,
    albumMbid: null,
    artistMbid: null,
  };

  it("names an album, a playlist and a station", () => {
    expect(connectSourceOf({ ...album, albumRef: "30" }, null)).toEqual({
      type: "album",
      id: "30",
      label: "Dummy",
    });
    expect(connectSourceOf({ ...album, playlistId: "p1" }, null)).toEqual({
      type: "playlist",
      id: "p1",
      label: "Dummy",
    });
    expect(
      connectSourceOf(album, { seed: { trackIds: ["81"] }, label: "Roads" }),
    ).toEqual({
      type: "radio",
      id: "Roads",
      label: "Dummy",
      seed: { trackIds: ["81"] },
    });
    expect(connectSourceOf(null, null)).toBeNull();
  });

  it.each<[string, PlayerAlbumContext]>([
    [
      "Discover playlist",
      editorialContext({ provider: "mix", id: "daily-1", name: "Daily Mix 1" }),
    ],
    ["songs chart", chartContext("songs", "Top Songs")],
    ["genre chart", chartContext("132", "Top Pop")],
    ["artist", artistPlayerContext("Slowdive", "slowdive-mb")],
    [
      "flow",
      collectionPlayerContext({ kind: "flow", id: "f1", name: "Weekly" }),
    ],
    [
      "playlist",
      collectionPlayerContext({ kind: "shared", id: "p1", name: "Gym" }),
    ],
  ])("keeps the page of a %s on another player", (_case, context) => {
    expect(context.page).toBeTruthy();
    expect(albumContextOf(connectSourceOf(context, null))).toMatchObject({
      albumTitle: context.albumTitle,
      page: context.page,
    });
  });

  it("takes no station from a seedless source", () => {
    expect(stationOf({ type: "radio", id: "x" })).toBeNull();
    expect(stationOf({ type: "album", id: "x", seed: {} })).toBeNull();
  });
});

describe("jsonBytes", () => {
  it("counts bytes as UTF-8", () => {
    expect(jsonBytes("a")).toBe(3);
    expect(jsonBytes("é")).toBe(4);
    expect(jsonBytes("🎵")).toBe(6);
  });
});

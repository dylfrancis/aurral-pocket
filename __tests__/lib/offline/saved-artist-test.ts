import { setAuthToken, setBaseUrl } from "@/lib/api/client";
import { hasSavedMusicBy, savedMusicBy } from "@/lib/offline/saved-artist";
import type {
  SavedAlbum,
  SavedAlbumRoute,
  SavedItem,
  SavedPlaylist,
  SavedSong,
} from "@/lib/offline/saved-record";
import type { FlowJob } from "@/lib/types/flow";
import type { Album, Track } from "@/lib/types/library";

const QUEEN = "0383dadf-2a4e-4d10-a46a-e9e041da8eb3";
const OTHER_QUEEN = "5eecaf18-02ec-47af-a4f2-7831db373419";
const VARIOUS = "89ad4ac3-39f7-470e-963a-56509c546377";

const base = { userId: 1, savedAt: 0 };

function album(
  id: string,
  route: Partial<SavedAlbumRoute>,
  tracks: { id: string; artistName?: string; mbid?: string }[],
  releaseDate: string | null = null,
): SavedAlbum {
  return {
    ...base,
    kind: "album",
    id,
    route: {
      title: `Album ${id}`,
      artistName: "Queen",
      artistMbid: "",
      albumMbid: "",
      coverUrl: "",
      libraryAlbumId: id,
      artistId: "",
      ...route,
    },
    tracks: tracks.map(
      (track) =>
        ({
          mbid: "",
          trackName: `Song ${track.id}`,
          title: `Song ${track.id}`,
          streamPath: `/library/stream/${id}/${track.id}`,
          ...track,
        }) as Track,
    ),
    album: { releaseDate } as Album,
  };
}

function song(id: string, track: Partial<SavedSong["track"]>): SavedSong {
  return {
    ...base,
    kind: "song",
    id,
    track: {
      id,
      title: `Song ${id}`,
      artist: "Queen",
      album: "",
      artwork: null,
      streamPath: `/library/stream/9/${id}`,
      ...track,
    },
  };
}

function playlist(jobs: Partial<FlowJob>[]): SavedPlaylist {
  return {
    ...base,
    kind: "playlist",
    id: "pl-1",
    playlist: { id: "pl-1", name: "Road Trip" } as SavedPlaylist["playlist"],
    jobs: jobs.map(
      (job) =>
        ({
          trackName: `Song ${job.id}`,
          artistName: "Queen",
          albumName: null,
          artistMbid: null,
          albumMbid: null,
          trackMbid: null,
          status: "done",
          ...job,
        }) as FlowJob,
    ),
  };
}

/** Every song's id, as if each had its file on the phone. */
const idsIn = (items: SavedItem[]) =>
  new Set(
    items.flatMap((item) =>
      item.kind === "album"
        ? item.tracks.map((track) => track.id)
        : item.kind === "playlist"
          ? item.jobs.map((job) => job.id)
          : [item.id],
    ),
  );

function find(
  items: SavedItem[],
  artist = { mbid: QUEEN, name: "Queen" },
  savedIds = idsIn(items),
) {
  const music = savedMusicBy(artist, items, savedIds);
  return {
    name: music.name,
    albums: music.albums.map(({ id }) => id),
    songs: music.songs.map(({ id }) => id),
    queue: music.queue.map(({ id }) => id),
    has: hasSavedMusicBy(artist, items, savedIds),
  };
}

beforeAll(() => {
  setBaseUrl("https://music.example");
  setAuthToken("token");
});

describe("savedMusicBy", () => {
  it.each<[string, SavedItem, { albums?: string[]; songs?: string[] }]>([
    [
      "an album with the artist's MBID",
      album("1", { artistMbid: QUEEN, artistName: "Queen + Paul Rodgers" }, [
        { id: "10" },
      ]),
      { albums: ["1"] },
    ],
    [
      "an untagged artist's album, by name",
      album("1", { artistName: "QUEEN" }, [{ id: "10" }]),
      { albums: ["1"] },
    ],
    [
      "no album by another artist with the name",
      album("1", { artistMbid: OTHER_QUEEN }, [
        { id: "10", artistName: "Queen" },
      ]),
      {},
    ],
    [
      "a compilation's song, by its own credit",
      album("1", { artistMbid: VARIOUS, artistName: "Various Artists" }, [
        { id: "10", artistName: "Queen" },
        { id: "11", artistName: "David Bowie" },
      ]),
      { songs: ["10"] },
    ],
    [
      "a song with the artist's MBID, whatever its credit",
      song("10", { artistMbid: QUEEN, artist: "Queen feat. David Bowie" }),
      { songs: ["10"] },
    ],
    [
      "a song saved before its MBID was written, by name",
      song("10", {}),
      { songs: ["10"] },
    ],
    [
      "a compilation's song saved on its own",
      song("10", { artistMbid: VARIOUS }),
      { songs: ["10"] },
    ],
    [
      "a playlist's song with the artist's MBID or name",
      playlist([
        { id: "a", artistMbid: QUEEN },
        { id: "b" },
        { id: "c", artistMbid: OTHER_QUEEN },
        { id: "d", artistName: "Queens of the Stone Age" },
      ]),
      { songs: ["a", "b"] },
    ],
  ])("lists %s", (_case, item, { albums = [], songs = [] }) => {
    expect(find([item])).toMatchObject({
      albums,
      songs,
      has: albums.length + songs.length > 0,
    });
  });

  it("opens an untagged artist by its Library id", () => {
    const items = [
      album("1", { artistId: "4" }, [{ id: "10" }]),
      album("2", { artistId: "5" }, [{ id: "20" }]),
      song("30", { artistMbid: QUEEN }),
    ];

    expect(find(items, { mbid: "4", name: "Queen" })).toMatchObject({
      albums: ["1"],
      songs: ["30"],
    });
  });

  it("matches no name for an artist without one", () => {
    expect(
      find([song("10", { artist: "" })], { mbid: QUEEN, name: "" }).has,
    ).toBe(false);
  });

  it("leaves out what has no file on the phone yet", () => {
    const items = [
      album("1", { artistMbid: QUEEN }, [{ id: "10" }]),
      album("2", { artistMbid: QUEEN }, [{ id: "20" }, { id: "21" }]),
      song("30", { artistMbid: QUEEN }),
      playlist([{ id: "a", artistMbid: QUEEN }]),
    ];

    expect(find(items, undefined, new Set(["21"]))).toMatchObject({
      albums: ["2"],
      songs: [],
      queue: ["21"],
    });
    expect(find(items, undefined, new Set()).has).toBe(false);
  });

  it("plays albums newest first, then the songs, each once", () => {
    const items = [
      playlist([
        // The Library song saved on its own, and one an album has.
        { id: "a", artistMbid: QUEEN, libraryTrackId: 30 },
        { id: "b", artistMbid: QUEEN, libraryTrackId: 10 },
        // Outside the Library, known by its recording.
        { id: "c", artistMbid: QUEEN, trackMbid: "rec-20" },
        { id: "d", artistMbid: QUEEN, trackMbid: "rec-new" },
      ]),
      album("1", { artistMbid: QUEEN }, [{ id: "10" }], "1974-03-08"),
      album(
        "2",
        { artistMbid: QUEEN },
        [{ id: "20", mbid: "rec-20" }],
        "1980-06-30",
      ),
      album("3", { artistMbid: QUEEN }, [{ id: "40" }]),
      song("30", { artistMbid: QUEEN }),
    ];

    expect(find(items)).toMatchObject({
      albums: ["2", "1", "3"],
      songs: ["30", "b", "c", "d"],
      queue: ["20", "10", "40", "30", "d"],
    });
  });

  it.each([
    [
      "on its album",
      album("1", { artistMbid: VARIOUS, artistName: "Various Artists" }, [
        { id: "10", artistName: "Queen" },
      ]),
    ],
    ["on its own", song("10", { artistMbid: VARIOUS })],
  ])("plays a compilation's song saved %s as the artist's", (_case, item) => {
    const playedFor = (mbid: string) =>
      savedMusicBy(
        { mbid, name: "Queen" },
        [item],
        idsIn([item]),
      ).songs[0].toPlayerTrack();

    expect(playedFor(QUEEN)).toMatchObject({ id: "10", artistMbid: QUEEN });
    // An untagged artist has no MBID, and the album's isn't theirs.
    expect(playedFor("4")).toMatchObject({ id: "10", artistMbid: null });
  });

  it("takes the artist's name from their albums, not from a song's credit", () => {
    const items = [
      album("1", { artistMbid: QUEEN, artistName: "Queen & David Bowie" }, [
        { id: "10" },
      ]),
      album("2", { artistMbid: QUEEN }, [{ id: "20" }]),
    ];

    expect(
      find(items, { mbid: QUEEN, name: "Queen feat. Annie Lennox" }).name,
    ).toBe("Queen");
    expect(find([], { mbid: QUEEN, name: "Queen" }).name).toBe("Queen");
  });
});

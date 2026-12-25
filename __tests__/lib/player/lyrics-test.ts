import { setAuthToken, setBaseUrl } from "@/lib/api/client";
import {
  playableConnectTrack,
  shownConnectTrack,
  toConnectTrack,
} from "@/lib/player/connect-tracks";
import { activeLineIndex, lyricsLookupFor } from "@/lib/player/lyrics";
import {
  jobToPlayerTrack,
  queueTrackToPlayerTrack,
  type PlayerTrack,
} from "@/lib/player/track-item";
import type { FlowJob } from "@/lib/types/flow";

const libraryTrack: PlayerTrack = {
  id: "7",
  title: "Kid A",
  artist: "Radiohead",
  album: "Kid A",
  duration: 0,
  url: "https://test.example/api/library/stream/4/7",
  artwork: null,
  streamPath: "/library/stream/4/7",
  coverPath: null,
  trackMbid: null,
  artistMbid: null,
  albumMbid: null,
  favorite: null,
};

describe("lyricsLookupFor", () => {
  it("sends a Library track's album and track ids, so Aurral can read the file's own lyrics", () => {
    expect(lyricsLookupFor(libraryTrack)).toEqual({
      artist: "Radiohead",
      title: "Kid A",
      album: "Kid A",
      libraryAlbumId: "4",
      libraryTrackId: "7",
    });
  });

  describe("a playlist song whose file is in the Library", () => {
    const onPlaylistPage = () =>
      jobToPlayerTrack(
        {
          id: "job-1",
          playlistType: "pl-1",
          artistName: "Radiohead",
          trackName: "Kid A",
          albumName: "Kid A",
          artistMbid: null,
          albumMbid: null,
          trackMbid: null,
          status: "done",
          libraryOwned: true,
          libraryTrackId: 7,
          libraryAlbumId: 4,
        } satisfies FlowJob,
        { kind: "shared", id: "pl-1", name: "Road Trip" },
      )!;

    beforeEach(() => {
      setBaseUrl("https://test.example");
      setAuthToken("token-1");
    });

    it.each<[string, () => PlayerTrack]>([
      ["its playlist's page", onPlaylistPage],
      [
        "the queue another device saved to Aurral",
        () =>
          queueTrackToPlayerTrack(
            {
              id: "job-1",
              title: "Kid A",
              artist: "Radiohead",
              album: "Kid A",
              streamPath: "/playlists/stream/job-1",
              streamFormat: "mp3",
              quality: null,
              durationMs: null,
              artistMbid: null,
              albumMbid: null,
              trackMbid: null,
              libraryTrackId: 7,
              libraryAlbumId: 4,
              libraryArtistId: 2,
              artworkUrl: null,
              artworkSource: null,
            },
            null,
          )!,
      ],
      [
        "a queue handed over by another device",
        () => playableConnectTrack(toConnectTrack(onPlaylistPage())!)!,
      ],
      [
        "another device this phone controls",
        () => shownConnectTrack(toConnectTrack(onPlaylistPage())!),
      ],
    ])("sends the Library song's ids from %s", (_, build) => {
      expect(lyricsLookupFor(build())).toEqual({
        artist: "Radiohead",
        title: "Kid A",
        album: "Kid A",
        libraryAlbumId: "4",
        libraryTrackId: "7",
      });
    });
  });

  it("asks by name alone for a playlist song the Library doesn't have, and leaves off an empty album", () => {
    expect(
      lyricsLookupFor({
        ...libraryTrack,
        album: "",
        streamPath: "/playlists/stream/job-1",
      }),
    ).toEqual({ artist: "Radiohead", title: "Kid A" });
  });

  it("asks for a preview of the whole song, but not for its clip, whose times don't match", () => {
    const preview = { ...libraryTrack, streamPath: null, isPreview: true };

    expect(lyricsLookupFor(preview)).toEqual({
      artist: "Radiohead",
      title: "Kid A",
      album: "Kid A",
    });
    expect(lyricsLookupFor({ ...preview, isClip: true })).toBeNull();
  });
});

describe("activeLineIndex", () => {
  const lines = [
    { start: 10_000, value: "first" },
    { start: 15_000, value: "" },
    { start: 20_000, value: "second" },
  ];

  it.each([
    [9_999, -1],
    [10_000, 0],
    [17_500, 1],
    [600_000, 2],
  ])("at %i ms marks line %i", (positionMs, expected) => {
    expect(activeLineIndex(lines, positionMs)).toBe(expected);
  });
});

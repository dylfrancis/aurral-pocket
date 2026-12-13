import type { SharedLink } from "@/lib/api/share-links";
import { UNKNOWN_ALBUM, UNKNOWN_ARTIST } from "@/lib/player/track-item";
import {
  describeSharedLink,
  fileSharing,
  playerTrackShareTarget,
  songShareTarget,
} from "@/lib/share-links";

describe("songShareTarget", () => {
  // aurral.org refuses a manifest without them, so the sheet offers no Share.
  it.each([
    { title: "", artistName: "Radiohead" },
    { title: "Airbag", artistName: "  " },
  ])("makes none without a title and an artist: %p", (song) => {
    expect(songShareTarget(song)).toBeNull();
  });
});

describe("playerTrackShareTarget", () => {
  const ITEM = {
    id: "77",
    title: "Airbag",
    artist: "Radiohead",
    album: "OK Computer",
    duration: 0,
    url: "",
    artwork: null,
    streamPath: "/library/stream/12/77",
    coverPath: null,
    trackMbid: null,
    artistMbid: null,
    albumMbid: null,
    favorite: null,
  };

  // The player's stand-ins never go on a public page.
  it("drops the player's stand-in names", () => {
    expect(playerTrackShareTarget({ ...ITEM, artist: UNKNOWN_ARTIST })).toBe(
      null,
    );
    expect(
      playerTrackShareTarget({ ...ITEM, album: UNKNOWN_ALBUM })?.manifest
        .albumTitle,
    ).toBeNull();
  });
});

describe("fileSharing", () => {
  it.each([
    {
      kind: "album" as const,
      availability: { trackCount: 0, tunnelAvailable: true },
      canShareFiles: false,
      hint: "Nothing from this album is in your Library yet.",
    },
    {
      kind: "album" as const,
      availability: { trackCount: 12, tunnelAvailable: false },
      canShareFiles: false,
      hint: "Install cloudflared on your server to share playback.",
    },
    {
      kind: "album" as const,
      availability: { trackCount: 12, tunnelAvailable: true },
      canShareFiles: true,
      hint: "Anyone with the link can play 12 songs. Your server address stays hidden.",
    },
    {
      kind: "track" as const,
      availability: { trackCount: 1, tunnelAvailable: true },
      canShareFiles: true,
      hint: "Anyone with the link can play this song. Your server address stays hidden.",
    },
  ])("says $hint", ({ kind, availability, canShareFiles, hint }) => {
    expect(fileSharing(kind, availability)).toEqual({ canShareFiles, hint });
  });
});

// Local times, so the day boundaries hold in any time zone.
const NOW = new Date(2026, 11, 12, 9, 0).getTime();
const at = (day: number, hour: number) =>
  new Date(2026, 11, day, hour, 30).getTime();

const LINK: SharedLink = {
  id: "1",
  kind: "album",
  title: "OK Computer",
  artistName: "Radiohead",
  url: "https://aurral.org/s/sAbCdEfGhIjKlMnO",
  shareFiles: true,
  allowDownload: false,
  expiresAt: null,
  createdAt: NOW,
};

describe("describeSharedLink", () => {
  it.each([
    {
      link: { ...LINK, expiresAt: at(12, 18), allowDownload: true },
      line: /^Album · Radiohead · Files expire today at .+ · Downloads allowed$/,
    },
    {
      link: { ...LINK, expiresAt: at(13, 8) },
      line: /^Album · Radiohead · Files expire tomorrow at .+$/,
    },
    {
      link: { ...LINK, expiresAt: at(19, 8) },
      line: /^Album · Radiohead · Files until .*19/,
    },
    { link: LINK, line: /^Album · Radiohead · Files never expire$/ },
    {
      link: { ...LINK, expiresAt: NOW - 1 },
      line: /^Album · Radiohead · Files expired$/,
    },
    // An artist's name is the title already.
    {
      link: { ...LINK, kind: "artist" as const, title: "Radiohead" },
      line: /^Artist · Files never expire$/,
    },
    {
      link: {
        ...LINK,
        kind: "playlist" as const,
        artistName: "",
        shareFiles: false,
      },
      line: /^Playlist · Updates daily$/,
    },
  ])("reads $line", ({ link, line }) => {
    expect(describeSharedLink(link, NOW)).toMatch(line);
  });
});

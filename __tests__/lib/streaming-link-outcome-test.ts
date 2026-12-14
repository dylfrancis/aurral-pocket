import { linkOutcome } from "@/lib/streaming-link-outcome";
import type { StreamingLink } from "@/lib/types/search";

const URL = "https://open.spotify.com/album/2nLOHgzXzwFEpl62zAgCEC";

const AFTER_HOURS: StreamingLink = {
  kind: "album",
  artist: { name: "The Weeknd", mbid: "weeknd" },
  album: { title: "After Hours", mbid: "rg-after-hours" },
  track: null,
  source: "spotify",
};

describe("linkOutcome", () => {
  it("names an album's release group, for the Library to be asked about", () => {
    expect(linkOutcome(AFTER_HOURS, URL)).toEqual({
      type: "album",
      release: {
        mbid: "rg-after-hours",
        title: "After Hours",
        artistName: "The Weeknd",
        artistMbid: "weeknd",
      },
    });
  });

  it("searches for an album with no MusicBrainz match, even when its artist has one", () => {
    expect(
      linkOutcome(
        { ...AFTER_HOURS, album: { title: "After Hours", mbid: null } },
        URL,
      ),
    ).toEqual({
      type: "search",
      query: "After Hours The Weeknd",
      filter: "albums",
    });
  });

  it("opens an artist's page, or searches for the name without a match", () => {
    const artist: StreamingLink = {
      kind: "artist",
      artist: { name: "Radiohead", mbid: "radiohead" },
      album: null,
      track: null,
      source: "spotify",
    };
    expect(linkOutcome(artist, URL)).toEqual({
      type: "page",
      href: {
        pathname: "/artist/[mbid]",
        params: { mbid: "radiohead", name: "Radiohead" },
      },
    });
    expect(
      linkOutcome(
        { ...artist, artist: { name: "Radiohead", mbid: null } },
        URL,
      ),
    ).toEqual({ type: "search", query: "Radiohead", filter: "artists" });
  });

  it("shows a song as a match, looked up again by the link Aurral read", () => {
    const song: StreamingLink = {
      kind: "track",
      artist: { name: "The Weeknd", mbid: "weeknd" },
      album: { title: "After Hours", mbid: "rg-after-hours" },
      track: { title: "Blinding Lights", mbid: "rec-blinding" },
      source: "spotify",
    };
    expect(linkOutcome(song, URL)).toEqual({
      type: "song",
      match: {
        title: "Blinding Lights",
        artist: "The Weeknd",
        album: "After Hours",
        artworkUrl: null,
        appleMusicUrl: URL,
        isrc: null,
        shazamId: null,
      },
    });
  });
});

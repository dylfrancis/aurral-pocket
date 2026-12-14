import { ApiError } from "@/lib/api/client";
import {
  LINK_SERVICES,
  LinkLookupError,
  expandShortLink,
  firstLinkIn,
  linkFailure,
  linkFromSharePayloads,
  serviceLinkState,
  serviceOf,
} from "@/lib/streaming-links";

const SPOTIFY_SONG = "https://open.spotify.com/track/0VjIjW4GlUZAMYd2vXMi3b";

describe("firstLinkIn", () => {
  it("takes the link out of the text an app shares with it", () => {
    expect(
      firstLinkIn(
        `Listen to Blinding Lights on Spotify: ${SPOTIFY_SONG}?si=a1`,
      ),
    ).toBe(`${SPOTIFY_SONG}?si=a1`);
  });

  it("leaves off the punctuation a sentence puts after a link", () => {
    expect(firstLinkIn(`Have you heard this (${SPOTIFY_SONG}).`)).toBe(
      SPOTIFY_SONG,
    );
    expect(firstLinkIn(`“${SPOTIFY_SONG}”`)).toBe(SPOTIFY_SONG);
  });

  it("finds nothing in text without a link", () => {
    expect(firstLinkIn("Blinding Lights by The Weeknd")).toBeNull();
  });
});

describe("linkFromSharePayloads", () => {
  it("prefers the shared link to links in the shared text", () => {
    expect(
      linkFromSharePayloads([
        { shareType: "text", value: "See https://example.com/other" },
        { shareType: "url", value: SPOTIFY_SONG },
      ]),
    ).toBe(SPOTIFY_SONG);
  });

  it("reads the link out of shared text", () => {
    expect(
      linkFromSharePayloads([
        { shareType: "text", value: `Listen on Spotify: ${SPOTIFY_SONG}` },
      ]),
    ).toBe(SPOTIFY_SONG);
  });

  it("is null for a share with no link", () => {
    expect(
      linkFromSharePayloads([{ shareType: "text", value: "no link here" }]),
    ).toBeNull();
    expect(linkFromSharePayloads([])).toBeNull();
  });
});

describe("hosts", () => {
  it("names the service a link is from, short links included", () => {
    expect(serviceOf(SPOTIFY_SONG)?.name).toBe("Spotify");
    expect(serviceOf("https://spotify.link/abc")?.name).toBe("Spotify");
    expect(serviceOf("https://WWW.Deezer.com/en/album/1")?.name).toBe("Deezer");
    expect(serviceOf("https://listen.tidal.com/album/1")?.name).toBe("TIDAL");
    expect(serviceOf("https://example.com/album/1")).toBeNull();
  });
});

describe("expandShortLink", () => {
  const fetchMock = jest.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock;
  });

  it("leaves a full link as it is, without fetching", async () => {
    await expect(expandShortLink(SPOTIFY_SONG)).resolves.toBe(SPOTIFY_SONG);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("follows a short link's redirect", async () => {
    fetchMock.mockResolvedValue({
      url: `${SPOTIFY_SONG}?si=1`,
      text: async () => "",
    });
    await expect(expandShortLink("https://spotify.link/abc")).resolves.toBe(
      `${SPOTIFY_SONG}?si=1`,
    );
  });

  it("doesn't take a redirect away from the service, such as to the App Store", async () => {
    fetchMock.mockResolvedValue({
      url: "https://apps.apple.com/app/id324684580",
      text: async () => "",
    });
    await expect(expandShortLink("https://spotify.link/abc")).resolves.toBe(
      "https://spotify.link/abc",
    );
  });

  it("reads the full link from a page that doesn't redirect", async () => {
    fetchMock.mockResolvedValue({
      url: "https://spotify.link/abc",
      text: async () =>
        `<html><meta property="og:url" content="${SPOTIFY_SONG}"></html>`,
    });
    await expect(expandShortLink("https://spotify.link/abc")).resolves.toBe(
      SPOTIFY_SONG,
    );
  });

  it("sends a short link it can't follow as it is", async () => {
    fetchMock.mockRejectedValue(new TypeError("Network request failed"));
    await expect(
      expandShortLink("https://link.deezer.com/s/30ZBbBC"),
    ).resolves.toBe("https://link.deezer.com/s/30ZBbBC");
  });
});

describe("linkFailure", () => {
  const refusal = (code: string, message: string) =>
    new ApiError(400, message, {
      error: "Failed to resolve link",
      message,
      code,
    });

  it("explains a link Aurral doesn't take, in place of the web's wording", () => {
    expect(
      linkFailure(
        "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M",
        refusal("LINK_UNSUPPORTED", "Enter a Spotify … link"),
      ),
    ).toEqual({
      title: "Aurral can't open this link",
      message:
        "It opens albums, songs and artists, not playlists or other pages.",
    });
  });

  it("names the services for a link from elsewhere, or a share with none", () => {
    const expected = {
      title: "Aurral can't open this link",
      message:
        "It opens album, song and artist links from Spotify, Apple Music, YouTube Music, TIDAL, Deezer and song.link.",
    };
    expect(linkFailure(null, undefined)).toEqual(expected);
    expect(
      linkFailure(
        "https://example.com/a",
        refusal("LINK_UNSUPPORTED", "Enter a Spotify … link"),
      ),
    ).toEqual(expected);
  });

  it("shows Aurral's own message for the other refusals", () => {
    expect(
      linkFailure(
        SPOTIFY_SONG,
        refusal(
          "LINK_SERVICE_RATE_LIMITED",
          "Spotify is rate limiting requests; try again later",
        ),
      ),
    ).toEqual({
      title: "Couldn't open the link",
      message: "Spotify is rate limiting requests; try again later",
    });
  });

  it("says a short link couldn't be followed, rather than that it's unsupported", () => {
    expect(
      linkFailure(
        "https://spotify.link/abc",
        new LinkLookupError(
          "https://spotify.link/abc",
          refusal("LINK_UNSUPPORTED", "Enter a Spotify … link"),
        ),
      ),
    ).toEqual({
      title: "Couldn't open the link",
      message:
        "The Spotify short link couldn't be followed. Check your connection and try again.",
    });
  });

  it("judges a followed short link by the full link it led to", () => {
    expect(
      linkFailure(
        "https://spotify.link/abc",
        new LinkLookupError(
          "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M",
          refusal("LINK_UNSUPPORTED", "Enter a Spotify … link"),
        ),
      ).message,
    ).toBe("It opens albums, songs and artists, not playlists or other pages.");
  });

  it("says when Aurral couldn't be reached", () => {
    expect(
      linkFailure(SPOTIFY_SONG, new ApiError(0, "Network request failed")),
    ).toEqual({
      title: "Couldn't open the link",
      message: "Aurral couldn't be reached. Please try again.",
    });
  });
});

describe("serviceLinkState", () => {
  const spotify = LINK_SERVICES[0];

  it("is on only when every one of the service's sites is", () => {
    expect(
      serviceLinkState(spotify, {
        allowed: true,
        hosts: { "open.spotify.com": "selected", "spotify.link": "selected" },
      }),
    ).toBe("on");
    expect(
      serviceLinkState(spotify, {
        allowed: true,
        hosts: { "open.spotify.com": "selected", "spotify.link": "none" },
      }),
    ).toBe("some");
    expect(
      serviceLinkState(spotify, {
        allowed: true,
        hosts: { "open.spotify.com": "none", "spotify.link": "none" },
      }),
    ).toBe("off");
  });

  it("is off for every service while links can't open the app", () => {
    expect(
      serviceLinkState(spotify, {
        allowed: false,
        hosts: { "open.spotify.com": "selected", "spotify.link": "selected" },
      }),
    ).toBe("off");
  });
});

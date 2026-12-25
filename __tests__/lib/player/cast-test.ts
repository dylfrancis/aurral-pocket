import { setAuthToken, setBaseUrl } from "@/lib/api/client";
import {
  castCanReachServer,
  castSmallerUrl,
  castUrl,
  castWindow,
  onAurralConnect,
} from "@/lib/player/cast";
import {
  forgetPreviewSources,
  rejectPreviewSource,
} from "@/lib/player/preview-sources";
import type { PlayerTrack } from "@/lib/player/track-item";

function song(overrides: Partial<PlayerTrack> = {}): PlayerTrack {
  return {
    id: "77",
    title: "Roads",
    artist: "Portishead",
    album: "Dummy",
    duration: 305,
    url: "https://test.example/api/library/stream/12/77?token=t",
    artwork: null,
    streamPath: "/library/stream/12/77",
    coverPath: null,
    trackMbid: null,
    artistMbid: null,
    albumMbid: null,
    favorite: null,
    ...overrides,
  };
}

beforeEach(() => {
  setBaseUrl("https://test.example");
  setAuthToken("t");
});

describe("castUrl", () => {
  const stream = "https://test.example/api/library/stream/12/77";

  it.each([
    ["FLAC", `${stream}?token=t#type=audio/flac`],
    ["MP3", `${stream}?token=t#type=audio/mpeg`],
    ["AAC", `${stream}?token=t#type=audio/mp4`],
    // No Cast device decodes ALAC, and a file without a label could be ALAC.
    ["ALAC", `${stream}?format=flac&token=t#type=audio/flac`],
    [null, `${stream}?format=flac&token=t#type=audio/flac`],
    ["DSF", `${stream}?format=mp3&maxBitRate=320&token=t#type=audio/mpeg`],
  ])("sends %s as something a Cast device plays", (audioFormat, url) => {
    expect(castUrl(song({ audioFormat }))).toBe(url);
  });

  it("sends a preview clip as it is", () => {
    const url = "https://preview.example/9.mp3";
    expect(castUrl(song({ streamPath: null, url }))).toBe(url);
  });

  describe("of a song the Library doesn't have", () => {
    const preview = song({
      streamPath: null,
      url: "https://test.example/clips/77?token=t",
      isPreview: true,
      clipPath: "/clips/77",
    });

    afterEach(() => forgetPreviewSources());

    it("waits until Aurral says what it plays, as the device keeps what it's given first", () => {
      expect(castUrl(preview)).toBeNull();
    });

    it("sends its clip once the whole song has failed", () => {
      rejectPreviewSource(preview, "full");
      expect(castUrl(preview)).toBe("https://test.example/clips/77?token=t");
    });
  });
});

describe("castSmallerUrl", () => {
  const mp3 =
    "https://test.example/api/library/stream/12/77?format=mp3&maxBitRate=320&token=t#type=audio/mpeg";

  it.each([
    ["FLAC", null],
    ["ALAC", null],
    // A file without a label could be lossless.
    [null, null],
    ["MP3", 1411],
  ])("sends %s at %s kbps as MP3 320", (audioFormat, bitrateKbps) => {
    expect(castSmallerUrl(song({ audioFormat, bitrateKbps }))).toBe(mp3);
  });

  it.each([
    ["MP3", null],
    ["AAC", 256],
    ["FLAC", 320],
    // DSD already goes as MP3 320.
    ["DSF", null],
  ])("keeps %s at %s kbps as it is", (audioFormat, bitrateKbps) => {
    expect(castSmallerUrl(song({ audioFormat, bitrateKbps }))).toBeUndefined();
  });

  it("keeps a preview clip as it is", () => {
    const url = "https://preview.example/9.mp3";
    expect(castSmallerUrl(song({ streamPath: null, url }))).toBeUndefined();
  });
});

it.each([
  ["https://home-server.aurral.dev", true],
  ["https://AURRAL.DEV:443", true],
  ["https://music.example", false],
  ["https://aurral.dev.example", false],
  ["https://notaurral.dev", false],
])("tells %s is on Aurral Connect: %s", (url, connect) => {
  expect(onAurralConnect(url)).toBe(connect);
});

describe("castWindow", () => {
  const queueOf = (length: number) =>
    Array.from({ length }, (_, index) => song({ id: String(index) }));
  const ids = (length: number, index: number, repeats = false) =>
    castWindow(queueOf(length), index, repeats).map(({ id }) => Number(id));

  it("holds a short queue whole, so the device can repeat it", () => {
    expect(ids(50, 30)).toHaveLength(50);
  });

  it("holds the songs around the current one in a long queue", () => {
    const held = ids(500, 100);
    expect([held[0], held.at(-1), held.length]).toEqual([90, 139, 50]);
  });

  it("runs on into the start of a long queue that repeats", () => {
    expect(ids(500, 480).at(-1)).toBe(499);
    const held = ids(500, 480, true);
    expect([held.at(-1), held.length]).toEqual([19, 50]);
  });
});

it("can't cast over the in-app Tailscale connection", () => {
  expect(castCanReachServer()).toBe(true);
  setBaseUrl("http://127.0.0.1:47862");
  expect(castCanReachServer()).toBe(false);
});

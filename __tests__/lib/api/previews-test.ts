const mockFetch = jest.fn();
jest.mock("expo/fetch", () => ({
  fetch: (...args: unknown[]) => mockFetch(...args),
}));

import {
  ApiError,
  api,
  setAuthToken,
  setBaseUrl,
  setCustomHeaders,
} from "@/lib/api/client";
import {
  clipExists,
  fullPreviewUrl,
  isFullPreviewUrl,
  prepareFullPreview,
} from "@/lib/api/previews";

const MBID = "6b9c4e53-5f1b-4a0e-9d0b-0a4f0b3f3a11";
const SONG = {
  artist: "Radiohead",
  title: "Idioteque",
  album: "Kid A",
  duration: 309.2,
  trackMbid: MBID as string | null,
};

let get: jest.SpyInstance;

beforeEach(() => {
  setBaseUrl("https://test.example");
  setAuthToken("t");
  mockFetch.mockReset();
  get = jest.spyOn(api, "get").mockResolvedValue(undefined);
});

afterEach(() => {
  get.mockRestore();
  setCustomHeaders({});
});

function paramsOf(url: string | null) {
  return Object.fromEntries(new URL(url!).searchParams);
}

describe("fullPreviewUrl", () => {
  it("names the song, its length and its recording", () => {
    const url = fullPreviewUrl(SONG);

    expect(isFullPreviewUrl(url!)).toBe(true);
    expect(paramsOf(url)).toEqual({
      artistName: "Radiohead",
      trackName: "Idioteque",
      albumName: "Kid A",
      trackMbid: MBID,
      durationMs: "309200",
      token: "t",
    });
  });

  it("leaves out an id that isn't an MBID, which Aurral refuses", () => {
    expect(
      paramsOf(fullPreviewUrl({ ...SONG, trackMbid: "deezer:9" })),
    ).not.toHaveProperty("trackMbid");
  });

  it("is null for a song of unknown length, which Aurral never finds", () => {
    expect(fullPreviewUrl({ ...SONG, duration: 0 })).toBeNull();
  });
});

describe("prepareFullPreview", () => {
  it("has Aurral fetch the start of the song", async () => {
    await expect(prepareFullPreview(SONG)).resolves.toBe(true);

    expect(get).toHaveBeenCalledWith(
      "/previews",
      expect.objectContaining({
        params: expect.objectContaining({
          trackName: "Idioteque",
          prepare: "buffer",
        }),
        timeout: 35_000,
      }),
    );
  });

  it("is false when Aurral finds no whole song", async () => {
    get.mockRejectedValue(new ApiError(404, "Not found"));
    await expect(prepareFullPreview(SONG)).resolves.toBe(false);
  });

  it("rejects when Aurral gives no answer, which says nothing of the song", async () => {
    get.mockRejectedValue(new ApiError(502, "Bad gateway"));
    await expect(prepareFullPreview(SONG)).rejects.toThrow("Bad gateway");
  });
});

describe("clipExists", () => {
  it.each([
    { status: 302, exists: true },
    { status: 206, exists: true },
    { status: 404, exists: false },
  ])(
    "takes a $status as $exists, without following it to Apple",
    async ({ status, exists }) => {
      setCustomHeaders({ "X-Proxy-Key": "secret" });
      mockFetch.mockResolvedValue({ status });

      await expect(
        clipExists("https://test.example/api/deezer/preview?token=t"),
      ).resolves.toBe(exists);

      expect(mockFetch).toHaveBeenCalledWith(
        "https://test.example/api/deezer/preview?token=t",
        expect.objectContaining({ redirect: "manual" }),
      );
    },
  );
});

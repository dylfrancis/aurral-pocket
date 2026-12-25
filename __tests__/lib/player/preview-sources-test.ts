const mockPrepare = jest.fn<Promise<boolean>, [unknown]>();
const mockClipExists = jest.fn<Promise<boolean>, [string]>();
jest.mock("@/lib/api/previews", () => ({
  ...jest.requireActual("@/lib/api/previews"),
  prepareFullPreview: (song: unknown) => mockPrepare(song),
  clipExists: (url: string) => mockClipExists(url),
}));
jest.mock("@/lib/player/player-log", () => ({ notePlayer: jest.fn() }));

import { setAuthToken, setBaseUrl } from "@/lib/api/client";
import {
  findPreviewSource,
  forgetPreviewSources,
  isClipUrl,
  knownPreviewSource,
  previewUrl,
  rejectPreviewSource,
} from "@/lib/player/preview-sources";

const SONG = {
  artist: "Radiohead",
  title: "Idioteque",
  album: "Kid A",
  duration: 309,
  trackMbid: null,
  clipPath: "/clips/1",
};
const CLIP = "https://test.example/clips/1?token=t";

beforeEach(() => {
  setBaseUrl("https://test.example");
  setAuthToken("t");
  forgetPreviewSources();
  mockPrepare.mockReset().mockResolvedValue(true);
  mockClipExists.mockReset().mockResolvedValue(true);
});

afterEach(() => {
  jest.restoreAllMocks();
});

it("plays the whole song when Aurral finds one, without asking for a clip", async () => {
  await expect(findPreviewSource(SONG)).resolves.toBe("full");

  expect(previewUrl(SONG)).toContain("/api/previews?");
  expect(isClipUrl(previewUrl(SONG)!)).toBe(false);
  expect(mockClipExists).not.toHaveBeenCalled();
});

it.each([
  { when: "Aurral finds no whole song", whole: () => Promise.resolve(false) },
  {
    when: "Aurral gives no answer about the whole song",
    whole: () => Promise.reject(new Error("Timed out")),
  },
])("plays the clip when $when", async ({ whole }) => {
  mockPrepare.mockImplementation(whole);

  await expect(findPreviewSource(SONG)).resolves.toBe("clip");

  expect(previewUrl(SONG)).toBe(CLIP);
  expect(isClipUrl(CLIP)).toBe(true);
});

it("knows a song with neither", async () => {
  mockPrepare.mockResolvedValue(false);
  mockClipExists.mockResolvedValue(false);

  await expect(findPreviewSource(SONG)).resolves.toBe("none");
  expect(previewUrl(SONG)).toBeNull();
});

it("keeps no answer when nothing answers, so the next ask is a new one", async () => {
  mockPrepare.mockRejectedValue(new Error("offline"));
  mockClipExists.mockRejectedValue(new Error("offline"));

  await expect(findPreviewSource(SONG)).resolves.toBeNull();
  expect(knownPreviewSource(SONG)).toBeNull();

  mockPrepare.mockResolvedValue(true);
  await expect(findPreviewSource(SONG)).resolves.toBe("full");
});

it("asks once for a song asked about twice at once", async () => {
  await Promise.all([findPreviewSource(SONG), findPreviewSource(SONG)]);
  await findPreviewSource(SONG);

  expect(mockPrepare).toHaveBeenCalledTimes(1);
});

it("asks about one song at a time, and not about those skipped past", async () => {
  const answers: ((found: boolean) => void)[] = [];
  mockPrepare.mockImplementation(
    () => new Promise((resolve) => answers.push(resolve)),
  );
  const songs = ["A", "B", "C"].map((title) => ({ ...SONG, title }));

  const [first, second, third] = songs.map(findPreviewSource);
  await expect(second).resolves.toBeNull();
  expect(mockPrepare).toHaveBeenCalledTimes(1);

  answers[0](true);
  await expect(first).resolves.toBe("full");
  answers[1](true);
  await expect(third).resolves.toBe("full");
  expect(mockPrepare.mock.calls.map(([song]) => song)).toEqual([
    songs[0],
    songs[2],
  ]);
  expect(knownPreviewSource(songs[1])).toBeNull();
});

it("asks again after five minutes, as Aurral keeps what it found that long", async () => {
  await findPreviewSource(SONG);
  const later = Date.now() + 5 * 60_000;
  jest.spyOn(Date, "now").mockReturnValue(later);

  expect(knownPreviewSource(SONG)).toBeNull();
  await findPreviewSource(SONG);
  expect(mockPrepare).toHaveBeenCalledTimes(2);
});

it("gives way from the whole song to its clip, then to nothing", async () => {
  await findPreviewSource(SONG);

  expect(rejectPreviewSource(SONG, "full")).toBe("clip");
  expect(previewUrl(SONG)).toBe(CLIP);
  expect(rejectPreviewSource(SONG, "clip")).toBe("none");
  expect(previewUrl(SONG)).toBeNull();
});

it("keeps no answer for an account that has been left", async () => {
  let answer: (found: boolean) => void = () => {};
  mockPrepare.mockReturnValue(
    new Promise((resolve) => {
      answer = resolve;
    }),
  );
  const asked = findPreviewSource(SONG);

  forgetPreviewSources();
  answer(true);

  await expect(asked).resolves.toBeNull();
  expect(knownPreviewSource(SONG)).toBeNull();
});

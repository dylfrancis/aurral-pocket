import { headExtension, readHead } from "@/lib/offline/track-head";

const text = (value: string) => [...value].map((char) => char.charCodeAt(0));
const uint24 = (value: number) => [
  (value >>> 16) & 255,
  (value >>> 8) & 255,
  value & 255,
];
const zeros = (count: number) => Array.from({ length: count }, () => 0);

/** A FLAC's start: its STREAMINFO block, then a cover as the last one. */
function flac(cover: number): number[] {
  const streamInfo = [0, ...uint24(34), ...zeros(34)];
  return [
    ...text("fLaC"),
    ...streamInfo,
    0x86,
    ...uint24(cover),
    ...zeros(cover),
  ];
}

function atom(type: string, size: number): number[] {
  return [0, ...uint24(size), ...text(type), ...zeros(size - 8)];
}

/** A file that starts with `start`, with `audio` bytes after it. */
function file(start: number[], audio: number) {
  const totalBytes = start.length + audio;
  const bytes = new Uint8Array(totalBytes);
  bytes.set(start);
  return jest.fn(async (from: number, to: number) => ({
    bytes: bytes.slice(from, to),
    totalBytes,
  }));
}

describe("readHead", () => {
  const ID3 = [...text("ID3"), 4, 0, 0, 0, 0, 1, 72, ...zeros(200)];
  const MP4_INDEX = [...atom("ftyp", 24), ...atom("moov", 5_000)];

  it.each([
    { kind: "a FLAC", start: flac(1_000) },
    { kind: "a FLAC with a big cover", start: flac(3_000_000) },
    { kind: "an MP3 with a tag", start: ID3 },
    { kind: "a FLAC behind a tag", start: [...ID3, ...flac(1_000)] },
    { kind: "an MP4", start: [...MP4_INDEX, ...atom("mdat", 8)] },
  ])(
    "keeps the tags and cover of $kind, and 10 seconds of audio",
    async ({ start }) => {
      const head = await readHead(file(start, 20_000_000), 200);

      expect(head?.bytes.byteLength).toBe(start.length + 1_000_000);
      expect(head?.totalBytes).toBe(start.length + 20_000_000);
    },
  );

  it("asks for no byte twice", async () => {
    const read = file(flac(3_000_000), 20_000_000);

    await readHead(read, 200);

    read.mock.calls.slice(1).forEach(([from], index) => {
      expect(from).toBe(read.mock.calls[index][1]);
    });
  });

  it("leaves 2 MB for the tags of a format it can't read", async () => {
    const head = await readHead(file(text("OggS"), 19_999_996), 200);
    expect(head?.bytes.byteLength).toBe(3_000_000);
  });

  it("counts a song of unknown length as CD quality, and keeps a short one whole", async () => {
    const unknown = await readHead(file(flac(10), 40_000_000), 0);
    expect(unknown?.bytes.byteLength).toBe(flac(10).length + 1_764_000);
    const short = await readHead(file(flac(10), 50_000), 5);
    expect(short?.bytes.byteLength).toBe(flac(10).length + 50_000);
  });

  it.each([
    {
      kind: "an MP4 with its index at the end",
      start: [...atom("ftyp", 24), ...atom("mdat", 8)],
    },
    {
      kind: "a FLAC whose cover is longer than the file",
      start: [...text("fLaC"), 6, 255, 255, 255],
    },
  ])("keeps none of $kind", async ({ start }) => {
    expect(await readHead(file(start, 1_000_000), 200)).toBeNull();
  });
});

it("names a head by its bytes, as a copy's format isn't its original's", () => {
  expect(headExtension(new Uint8Array(flac(10)))).toBe("flac");
  expect(headExtension(new Uint8Array(atom("ftyp", 24)))).toBe("m4a");
  expect(headExtension(new Uint8Array(zeros(24)))).toBeNull();
});

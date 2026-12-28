import { assessPath } from "@/lib/player/audio-path";

const output = {
  entryId: "1",
  sampleRate: 96000,
  bitsPerSample: 24,
  channels: 2,
  playerVolume: 1,
  boostDb: 0,
  speed: 1,
  equalized: false,
  systemVolume: 1,
  transport: "USB",
  device: "DAC",
};
const path = {
  source: { sampleRate: 96000, bitsPerSample: 24 },
  stream: {
    entryId: "1",
    codec: "FLAC",
    sampleRate: 96000,
    bitsPerSample: 24,
    bitrateKbps: 2000,
  },
  output,
  transcoded: false,
  remote: false,
  playing: true,
};

it("does not certify bit-perfect playback from matching rates or a USB route", () => {
  expect(assessPath(path)).toMatchObject({
    changed: false,
    reason: expect.stringContaining("may still change"),
  });
});

it.each([
  { sampleRate: 48000 },
  { bitsPerSample: 16 },
  { playerVolume: 0.7 },
  { boostDb: 3 },
  { equalized: true },
  { speed: 1.25 },
])("detects an altered path %o", (change) => {
  expect(
    assessPath({ ...path, output: { ...output, ...change } }).changed,
  ).toBe(true);
});

it("flags a lossy conversion even if the sample rate is unchanged", () => {
  expect(assessPath({ ...path, transcoded: true }).changed).toBe(true);
});

it("distinguishes missing data, Bluetooth and remote playback from proven changes", () => {
  expect(assessPath({ ...path, stream: null, output: null }).reason).toContain(
    "could not measure",
  );
  expect(
    assessPath({ ...path, output: { ...output, transport: "Bluetooth A2DP" } })
      .reason,
  ).toContain("Bluetooth");
  expect(
    assessPath({
      ...path,
      output: { ...output, playerVolume: 0 },
      remote: true,
    }).changed,
  ).toBe(false);
  expect(
    assessPath({
      ...path,
      output: { ...output, playerVolume: 0 },
      playing: false,
    }).changed,
  ).toBe(false);
});

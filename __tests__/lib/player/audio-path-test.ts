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
  ios: false,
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

it("reports a likely match independently of the external DAC", () => {
  expect(assessPath(path).likely).toBe(true);
  expect(assessPath({ ...path, source: {} }).likely).toBeFalsy();
});

it("excludes the iOS mixer but checks player gain and stream quality", () => {
  const ios = {
    ...path,
    ios: true,
    output: {
      ...output,
      sampleRate: 48000,
      bitsPerSample: 0,
      systemVolume: 0.5,
    },
  };
  expect(assessPath(ios).likely).toBe(true);
  expect(
    assessPath({ ...ios, output: { ...ios.output, playerVolume: 0.5 } })
      .changed,
  ).toBe(true);
  expect(
    assessPath({ ...ios, stream: { ...ios.stream, sampleRate: 48000 } })
      .changed,
  ).toBe(true);
  expect(
    assessPath({ ...ios, stream: { ...ios.stream, bitsPerSample: 16 } })
      .changed,
  ).toBe(true);
  expect(assessPath({ ...ios, output: null }).likely).toBeFalsy();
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

import { processingLabels } from "@/lib/player/audio-path";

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

it("ignores system volume when listing player effects", () => {
  expect(processingLabels({ ...output, systemVolume: 0.5 })).toEqual([]);
});

it("lists active player effects in playback order", () => {
  expect(
    processingLabels({
      ...output,
      playerVolume: 0.5,
      boostDb: 3,
      equalized: true,
      speed: 1.25,
    }),
  ).toEqual(["-6.0 dB gain", "+3.0 dB boost", "EQ active", "1.25× speed"]);
});

it("labels a muted player", () => {
  expect(processingLabels({ ...output, playerVolume: 0 })).toEqual(["Muted"]);
});

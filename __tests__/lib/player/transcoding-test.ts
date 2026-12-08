let mockIosPlaysOggOpus = false;
jest.mock("@/modules/audio-output", () => ({
  iosPlaysOggOpus: () => mockIosPlaysOggOpus,
}));

import { IS_ANDROID } from "@/constants/platform";
import {
  DEFAULT_TRANSCODING,
  estimatedSaveBytes,
  saveTranscodeFor,
  supportsTranscodeFormat,
  transcodeForSource,
} from "@/lib/player/transcoding";

const flac = { audioFormat: "FLAC", bitrateKbps: 840 };
const profiles = {
  ...DEFAULT_TRANSCODING,
  cellular: { format: "mp3", kbps: 96, losslessOnly: true },
  wifi: { format: "aac", kbps: 192, losslessOnly: false },
} as const;

it("leaves both networks on Aurral's normal playback until configured", () => {
  expect(transcodeForSource(DEFAULT_TRANSCODING, false, flac)).toBeUndefined();
  expect(transcodeForSource(DEFAULT_TRANSCODING, true, flac)).toBeUndefined();
});

it("uses only the active network's profile and preserves lossy tracks in lossless-only mode", () => {
  expect(transcodeForSource(profiles, true, flac)).toEqual({
    format: "mp3",
    kbps: 96,
  });
  expect(transcodeForSource(profiles, false, flac)).toEqual({
    format: "aac",
    kbps: 192,
  });
  expect(
    transcodeForSource(profiles, true, {
      audioFormat: "AAC",
      bitrateKbps: 256,
    }),
  ).toBeUndefined();
  expect(
    transcodeForSource(profiles, false, {
      audioFormat: "AAC",
      bitrateKbps: 128,
    }),
  ).toBeUndefined();
});

it("prefers lossless on Wi-Fi and still allows fallback for an unsupported source", () => {
  const settings = {
    ...profiles,
    preferLosslessOnWifi: true,
    fallbackFormat: "mp3",
  } as const;
  expect(transcodeForSource(settings, false, flac)).toBeUndefined();
  expect(transcodeForSource(settings, false, { audioFormat: "APE" })).toEqual({
    format: "mp3",
    kbps: 192,
    required: true,
  });
});

it("asks for Opus only on a phone that plays it", () => {
  const opus = { format: "opus", kbps: 128, losslessOnly: false } as const;
  const request = { format: "opus", kbps: 128 };
  const settings = { ...DEFAULT_TRANSCODING, wifi: opus };

  mockIosPlaysOggOpus = true;
  expect(transcodeForSource(settings, false, flac)).toEqual(request);
  expect(saveTranscodeFor(opus, flac)).toEqual(request);

  mockIosPlaysOggOpus = false;
  const withoutIosSupport = IS_ANDROID ? request : undefined;
  expect(transcodeForSource(settings, false, flac)).toEqual(withoutIosSupport);
  expect(saveTranscodeFor(opus, flac)).toEqual(withoutIosSupport);
});

describe("offline saves", () => {
  const aac = { format: "aac", kbps: 192, losslessOnly: false } as const;

  it("keep the original until Offline Saves is set, and play their copies first", () => {
    expect(saveTranscodeFor(DEFAULT_TRANSCODING.offline, flac)).toBeUndefined();
    expect(DEFAULT_TRANSCODING.playSavedCopies).toBe(true);
  });

  it("convert only what's bigger than the bitrate, and only lossless files in lossless-only mode", () => {
    const mp3 = (bitrateKbps: number) => ({ audioFormat: "MP3", bitrateKbps });

    expect(saveTranscodeFor(aac, flac)).toEqual({ format: "aac", kbps: 192 });
    expect(saveTranscodeFor(aac, mp3(320))).toEqual({
      format: "aac",
      kbps: 192,
    });
    expect(saveTranscodeFor(aac, mp3(192))).toBeUndefined();
    expect(
      saveTranscodeFor({ ...aac, losslessOnly: true }, mp3(320)),
    ).toBeUndefined();
  });

  it("are sized at the copy's bitrate before saving", () => {
    const album = {
      size: 90_000_000,
      quality: "FLAC",
      streamFormat: "flac",
      bitrateKbps: 900,
    };

    expect(estimatedSaveBytes(album, aac)).toBe(19_200_000);
    expect(estimatedSaveBytes(album, DEFAULT_TRANSCODING.offline)).toBe(
      90_000_000,
    );
  });
});

(supportsTranscodeFormat("opus") ? it : it.skip)(
  "asks for Opus at 256 kbps at most, the highest a mono song converts at",
  () => {
    const opus = { format: "opus", kbps: 320, losslessOnly: false } as const;
    const settings = {
      ...DEFAULT_TRANSCODING,
      cellular: opus,
      wifi: { ...opus, format: "mp3" },
      fallbackFormat: "opus",
    } as const;

    expect(transcodeForSource(settings, true, flac)?.kbps).toBe(256);
    expect(saveTranscodeFor(opus, flac)?.kbps).toBe(256);
    expect(transcodeForSource(settings, false, flac)?.kbps).toBe(320);
    expect(transcodeForSource(settings, false, { audioFormat: "APE" })).toEqual(
      { format: "opus", kbps: 256, required: true },
    );
  },
);

jest.mock("burnt", () => ({ toast: jest.fn() }));
jest.mock("@/lib/player/player-log", () => ({ notePlayer: jest.fn() }));

let mockMissing: (missing: {
  track: unknown;
  paused: boolean;
}) => void = () => {};
jest.mock("@/lib/player/player", () => ({
  onPreviewMissing: (listener: typeof mockMissing) => {
    mockMissing = listener;
    return () => {};
  },
}));

import { renderHook } from "@testing-library/react-native";
import * as Burnt from "burnt";
import { usePreviewMissingToast } from "@/hooks/player/use-preview-missing-toast";
import {
  forgetPreviewSources,
  rejectPreviewSource,
} from "@/lib/player/preview-sources";

const SONG = {
  artist: "Radiohead",
  title: "Idioteque",
  duration: 309,
  album: "Kid A",
  trackMbid: null,
  clipPath: "/clips/1",
};

beforeEach(() => jest.clearAllMocks());
afterEach(() => forgetPreviewSources());

it.each([
  { none: true, paused: false, title: "No preview for Idioteque" },
  { none: true, paused: true, title: "Paused: no preview for Idioteque" },
  { none: false, paused: false, title: "Couldn't play Idioteque" },
])("says “$title”", async ({ none, paused, title }) => {
  if (none) rejectPreviewSource(SONG, "clip");
  await renderHook(() => usePreviewMissingToast());

  mockMissing({ track: SONG, paused });

  expect(Burnt.toast).toHaveBeenCalledWith(expect.objectContaining({ title }));
});

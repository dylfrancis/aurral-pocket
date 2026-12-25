jest.mock("burnt", () => ({ toast: jest.fn() }));
jest.mock("@/lib/player/player-log", () => ({ notePlayer: jest.fn() }));

import { act, renderHook } from "@testing-library/react-native";
import * as Burnt from "burnt";
import { useNoPreview } from "@/hooks/player/use-no-preview";
import {
  forgetPreviewSources,
  rejectPreviewSource,
} from "@/lib/player/preview-sources";

const ROW = { artist: "Radiohead", title: "Idioteque", durationMs: 309_000 };
const QUEUED = {
  artist: "Radiohead",
  title: "Idioteque",
  duration: 309,
  album: "Kid A",
  trackMbid: null,
  clipPath: "/clips/1",
};

beforeEach(() => jest.clearAllMocks());
afterEach(async () => {
  await act(async () => forgetPreviewSources());
});

it("plays a song until Aurral has found nothing for it, then grays it and says why", async () => {
  const play = jest.fn();
  const { result } = await renderHook(() => useNoPreview(ROW));
  expect(result.current.noPreview).toBe(false);
  result.current.orExplain(play);
  expect(play).toHaveBeenCalledTimes(1);

  // The player reached it, by its queue item.
  await act(async () => {
    rejectPreviewSource(QUEUED, "clip");
  });

  expect(result.current.noPreview).toBe(true);
  result.current.orExplain(play);
  expect(play).toHaveBeenCalledTimes(1);
  expect(Burnt.toast).toHaveBeenCalledWith(
    expect.objectContaining({ title: "No preview for this song" }),
  );
});

it("always plays a song in the Library", async () => {
  const play = jest.fn();
  const { result } = await renderHook(() => useNoPreview(null));

  result.current.orExplain(play);

  expect(result.current.noPreview).toBe(false);
  expect(play).toHaveBeenCalledTimes(1);
});

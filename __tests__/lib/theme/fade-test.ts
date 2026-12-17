const mockCover = jest.fn<Promise<boolean>, []>();
const mockReveal = jest.fn<Promise<void>, []>();
jest.mock("@/modules/screen-fade", () => ({
  ScreenFade: { cover: () => mockCover(), reveal: () => mockReveal() },
}));

import { AppState } from "react-native";
import { fadeColors, holdColorChanges } from "@/lib/theme/fade";

/** What happened, in order. */
let events: string[];
const change = () => events.push("change");
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  events = [];
  mockCover.mockImplementation(async () => {
    events.push("cover");
    return true;
  });
  mockReveal.mockImplementation(async () => {
    events.push("reveal");
  });
  AppState.currentState = "active";
});

it("changes the colors under a picture of the old ones, then reveals them", async () => {
  await fadeColors(change);

  expect(events).toEqual(["cover", "change", "reveal"]);
});

it("still changes them where the screen can't be pictured", async () => {
  mockCover.mockResolvedValueOnce(false);
  await fadeColors(change);
  mockCover.mockRejectedValueOnce(new Error("no window"));
  await fadeColors(change);

  expect(events.filter((event) => event === "change")).toHaveLength(2);
});

it("clears an earlier change's picture when the latest gets none of its own", async () => {
  const first = fadeColors(change);
  mockCover.mockResolvedValueOnce(false);
  await Promise.all([first, fadeColors(change)]);

  expect(events).toEqual(["cover", "change", "change", "reveal"]);
});

it("changes them at once in the background", () => {
  AppState.currentState = "background";
  void fadeColors(change);

  expect(events).toEqual(["change"]);
});

it("leaves the reveal to the last of two changes", async () => {
  await Promise.all([fadeColors(change), fadeColors(change)]);

  expect(events).toEqual(["cover", "cover", "change", "change", "reveal"]);
});

it("waits for everything that slides to come to rest", async () => {
  const releaseCover = holdColorChanges();
  const releaseTitle = holdColorChanges();
  const fading = fadeColors(change);

  releaseCover();
  releaseCover();
  await settle();
  expect(events).toEqual([]);

  releaseTitle();
  await fading;
  expect(events).toEqual(["cover", "change", "reveal"]);
});

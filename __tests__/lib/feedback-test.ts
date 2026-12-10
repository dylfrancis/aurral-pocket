jest.mock("expo-haptics", () => ({
  ...jest.requireActual("expo-haptics"),
  notificationAsync: jest.fn(),
  impactAsync: jest.fn(),
}));

import * as Burnt from "burnt";
import * as Haptics from "expo-haptics";
import { ApiError } from "@/lib/api/client";
import { errorMessage, notifyDone, notifyError } from "@/lib/feedback";

beforeEach(() => jest.clearAllMocks());

describe("errorMessage", () => {
  it.each([
    [
      "a server's refusal",
      new ApiError(409, "Already finished"),
      "Already finished",
    ],
    ["a player error", new Error("Cannot decode"), "Cannot decode"],
    ["a written reason", "Pick a smaller one.", "Pick a smaller one."],
    ["an error with no message", new Error(""), undefined],
    ["a value that isn't an error", { code: 1 }, undefined],
  ])("reads %s", (_kind, error, expected) => {
    expect(errorMessage(error)).toBe(expected);
  });
});

// Every toast says how it went with a haptic, so a failure is never silent.
it("pairs an error toast with the error haptic", () => {
  notifyError("Couldn't delete album", new ApiError(500, "Lidarr is down"));

  expect(Haptics.notificationAsync).toHaveBeenCalledWith(
    Haptics.NotificationFeedbackType.Error,
  );
  expect(Burnt.toast).toHaveBeenCalledWith({
    title: "Couldn't delete album",
    message: "Lidarr is down",
    preset: "error",
  });
});

it("pairs a done toast with the success haptic", () => {
  notifyDone("Added to Favorites");

  expect(Haptics.notificationAsync).toHaveBeenCalledWith(
    Haptics.NotificationFeedbackType.Success,
  );
  expect(Burnt.toast).toHaveBeenCalledWith({
    title: "Added to Favorites",
    preset: "done",
  });
});

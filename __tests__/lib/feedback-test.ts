jest.mock("expo-haptics", () => ({
  ...jest.requireActual("expo-haptics"),
  notificationAsync: jest.fn(),
  impactAsync: jest.fn(),
}));

import * as Burnt from "burnt";
import * as Haptics from "expo-haptics";
import { Alert, Platform, type AlertButton } from "react-native";
import { ApiError } from "@/lib/api/client";
import {
  confirmDestructive,
  errorMessage,
  notifyDone,
  notifyError,
} from "@/lib/feedback";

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

describe("confirmDestructive", () => {
  function ask(onConfirm: () => void, onCancel?: () => void) {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    confirmDestructive({
      title: "Delete Album?",
      confirm: "Delete",
      onConfirm,
      onCancel,
    });
    const [, , buttons, options] = alert.mock.calls[0];
    const button = (text: string) =>
      (buttons as AlertButton[]).find((b) => b.text === text)!;
    return { button, options };
  }

  it("acts, with the heavy tap, only from the destructive button", () => {
    const onConfirm = jest.fn();
    const { button } = ask(onConfirm);
    expect(Haptics.impactAsync).not.toHaveBeenCalled();

    button("Delete").onPress?.();

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(Haptics.impactAsync).toHaveBeenCalledWith(
      Haptics.ImpactFeedbackStyle.Heavy,
    );
  });

  // iOS shows the buttons as given with Cancel last, and Android stacks them
  // from the last up, so both read Delete Playlist, then the further choice.
  it("puts a further choice below the one that deletes less", () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const onConfirm = jest.fn();
    const onFurther = jest.fn();
    confirmDestructive({
      title: "Delete “Road Trip”?",
      confirm: "Delete Playlist",
      onConfirm,
      further: { confirm: "Delete Playlist and Songs", onConfirm: onFurther },
    });
    const buttons = alert.mock.calls[0][2] as AlertButton[];

    expect(buttons.map(({ text }) => text)).toEqual(
      Platform.OS === "ios"
        ? ["Cancel", "Delete Playlist", "Delete Playlist and Songs"]
        : ["Cancel", "Delete Playlist and Songs", "Delete Playlist"],
    );

    buttons
      .find(({ text }) => text === "Delete Playlist and Songs")
      ?.onPress?.();

    expect(onFurther).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(Haptics.impactAsync).toHaveBeenCalledWith(
      Haptics.ImpactFeedbackStyle.Heavy,
    );
  });

  // A switch that asked puts itself back when the answer isn't yes.
  it("cancels on Cancel and when Android dismisses the alert", () => {
    const onCancel = jest.fn();
    const { button, options } = ask(jest.fn(), onCancel);

    button("Cancel").onPress?.();
    options?.onDismiss?.();

    expect(onCancel).toHaveBeenCalledTimes(2);
  });
});

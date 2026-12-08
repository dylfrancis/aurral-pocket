jest.mock("@expo/ui", () => require("@/test-support/expo-ui"));

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "light"),
}));

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { expoConfig: { version: "1.2.3", extra: {} } },
}));

jest.mock("@/hooks/auth/use-server-health", () => ({
  useServerHealth: () => ({ data: undefined }),
}));

jest.mock("@/lib/player/player-log", () => ({
  readPlayerLog: jest.fn(),
}));

import React from "react";
import { Share } from "react-native";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { AboutScreen } from "@/components/settings/AboutScreen";
import { readPlayerLog } from "@/lib/player/player-log";

const mockReadLog = readPlayerLog as jest.Mock;
let share: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  share = jest
    .spyOn(Share, "share")
    .mockResolvedValue({ action: "sharedAction", activityType: undefined });
});

afterEach(() => {
  share.mockRestore();
});

describe("AboutScreen", () => {
  it("shares the player log under the app's version", async () => {
    mockReadLog.mockResolvedValue(
      "2026-01-01T00:00:00.000Z app restarted a dropped stream",
    );
    const { getByText } = await render(<AboutScreen />);

    await fireEvent.press(getByText("Share Player Log"));

    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(share).toHaveBeenCalledWith({
      message:
        "Aurral Pocket 1.2.3\n2026-01-01T00:00:00.000Z app restarted a dropped stream",
    });
  });

  it("says nothing was noted when the log is empty", async () => {
    mockReadLog.mockResolvedValue("");
    const { getByText } = await render(<AboutScreen />);

    await fireEvent.press(getByText("Share Player Log"));

    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(share).toHaveBeenCalledWith({
      message: "Aurral Pocket 1.2.3\nNothing noted yet.",
    });
  });

  it("stays quiet when the log can't be read", async () => {
    mockReadLog.mockRejectedValue(new Error("no file"));
    const { getByText } = await render(<AboutScreen />);

    await fireEvent.press(getByText("Share Player Log"));

    await waitFor(() => expect(mockReadLog).toHaveBeenCalled());
    expect(share).not.toHaveBeenCalled();
  });
});

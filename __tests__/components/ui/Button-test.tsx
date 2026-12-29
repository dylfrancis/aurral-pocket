jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "dark"),
}));

jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: { Medium: "medium" },
}));

import * as Haptics from "expo-haptics";
import { render, fireEvent } from "@testing-library/react-native";
import { Button } from "@/components/ui/Button";
import { useColorScheme } from "@/hooks/use-color-scheme";

const mockUseColorScheme = useColorScheme as jest.Mock;

/** An icon is hidden from screen readers. */
const HIDDEN = { includeHiddenElements: true };

beforeEach(() => {
  jest.clearAllMocks();
  mockUseColorScheme.mockReturnValue("dark");
});

describe("Button", () => {
  it("renders title text", async () => {
    const { getByText } = await render(
      <Button title="Press Me" onPress={() => {}} />,
    );
    expect(getByText("Press Me")).toBeTruthy();
  });

  it("calls onPress when pressed", async () => {
    const onPress = jest.fn();
    const { getByText } = await render(
      <Button title="Tap" onPress={onPress} />,
    );
    await fireEvent.press(getByText("Tap"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("shows ActivityIndicator when loading", async () => {
    const { queryByText, getByTestId } = await render(
      <Button title="Loading" onPress={() => {}} loading />,
    );
    expect(queryByText("Loading")).toBeNull();
    expect(getByTestId("button-loading-indicator")).toBeTruthy();
  });

  it("keeps its name and takes no press while loading", async () => {
    const onPress = jest.fn();
    const { getByRole } = await render(
      <Button title="Wait" onPress={onPress} loading />,
    );
    const button = getByRole("button", { name: "Wait" });
    expect(button).toBeBusy();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it("swaps only the icon for the spinner when it has one", async () => {
    const button = (loading: boolean) => (
      <Button title="Share" icon="share" onPress={() => {}} loading={loading} />
    );
    const { getByText, queryByTestId, rerender } = await render(button(false));
    expect(queryByTestId("icon-share", HIDDEN)).toBeTruthy();

    await rerender(button(true));
    expect(getByText("Share")).toBeTruthy();
    expect(queryByTestId("button-loading-indicator")).toBeTruthy();
    expect(queryByTestId("icon-share", HIDDEN)).toBeNull();
  });

  it.each([
    ["primary", undefined, 1],
    ["secondary", undefined, 0],
    ["outline", undefined, 0],
    ["inline", undefined, 0],
    // The press plays its own.
    ["primary", false, 0],
    ["outline", true, 1],
  ] as const)(
    "vibrates for a %s button with haptic %s: %d",
    async (variant, haptic, times) => {
      const { getByText } = await render(
        <Button
          title="Tap"
          variant={variant}
          haptic={haptic}
          onPress={() => {}}
        />,
      );
      await fireEvent.press(getByText("Tap"));
      expect(Haptics.impactAsync).toHaveBeenCalledTimes(times);
    },
  );

  it("is disabled when disabled prop is set", async () => {
    const onPress = jest.fn();
    const { getByText } = await render(
      <Button title="No" onPress={onPress} disabled />,
    );
    await fireEvent.press(getByText("No"));
    expect(onPress).not.toHaveBeenCalled();
  });

  it("renders inline variant", async () => {
    const { getByText } = await render(
      <Button title="Link" variant="inline" onPress={() => {}} />,
    );
    expect(getByText("Link")).toBeTruthy();
  });

  it("applies custom style", async () => {
    const { getByText } = await render(
      <Button title="Styled" onPress={() => {}} style={{ marginTop: 99 }} />,
    );
    expect(getByText("Styled")).toBeTruthy();
  });
});

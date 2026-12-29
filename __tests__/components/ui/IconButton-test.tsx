import { fireEvent, render } from "@testing-library/react-native";
import { IconButton } from "@/components/ui/IconButton";
import { MIN_TAP_SIZE } from "@/constants/theme";

describe("IconButton", () => {
  it.each([16, 32, 44, 50])(
    "takes a tap at least 44 across when drawn %d across",
    async (size) => {
      const { getByRole } = await render(
        <IconButton
          icon="close"
          size={size}
          accessibilityLabel="Close"
          onPress={() => {}}
        />,
      );
      const { hitSlop } = getByRole("button", { name: "Close" }).props;
      expect(size + hitSlop * 2).toBeGreaterThanOrEqual(MIN_TAP_SIZE);
    },
  );

  it("takes no press while disabled, and says so with its own state", async () => {
    const onPress = jest.fn();
    const { getByRole } = await render(
      <IconButton
        icon="lyrics"
        size={44}
        accessibilityLabel="Lyrics"
        accessibilityState={{ selected: true }}
        disabled
        onPress={onPress}
      />,
    );
    const button = getByRole("button", { name: "Lyrics" });
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
    expect(button).toBeDisabled();
    expect(button).toBeSelected();
  });
});

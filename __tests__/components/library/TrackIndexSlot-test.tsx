import { fireEvent, render, screen } from "@testing-library/react-native";
import {
  NumberWidthProbe,
  TrackIndexSlot,
} from "@/components/library/TrackIndexSlot";

jest.mock("@/components/library/PlayingBars", () => ({
  PlayingBars: () => null,
}));

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "dark"),
}));

describe("TrackIndexSlot", () => {
  it("shows a group's range on two lines, read as one number", async () => {
    await render(
      <TrackIndexSlot
        number="XIII–XV"
        highestNumber={34}
        numberWidth={40}
        isCurrent={false}
        isPlaying={false}
      />,
    );

    expect(screen.getByText("XIII")).toBeTruthy();
    expect(screen.getByText("–")).toBeTruthy();
    expect(screen.getByText("XV")).toBeTruthy();
    expect(screen.getByLabelText("XIII–XV")).toBeTruthy();
  });

  it("shows a track's own number on one line", async () => {
    await render(
      <TrackIndexSlot
        number={7}
        highestNumber={12}
        isCurrent={false}
        isPlaying={false}
      />,
    );

    expect(screen.getAllByText("7").length).toBeGreaterThan(0);
  });
});

describe("NumberWidthProbe", () => {
  it("leaves room for a hung dash on both sides of the widest numeral", async () => {
    const onWidth = jest.fn();
    await render(
      <NumberWidthProbe lines={["XXIII–", "XXIV"]} onWidth={onWidth} />,
    );
    const layout = (width: number) => ({
      nativeEvent: { layout: { x: 0, y: 0, width, height: 16 } },
    });

    const hidden = { includeHiddenElements: true };
    await fireEvent(
      screen.getByText("XXIII\nXXIV", hidden),
      "layout",
      layout(30.2),
    );
    expect(onWidth).not.toHaveBeenCalled();
    await fireEvent(screen.getByText("–", hidden), "layout", layout(6));

    expect(onWidth).toHaveBeenLastCalledWith(43);
  });
});

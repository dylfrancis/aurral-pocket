jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => "light",
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ bottom: 0 }),
}));
jest.mock("react-native-reorderable-list", () => {
  const React = require("react");
  const { FlatList } = require("react-native");
  return {
    __esModule: true,
    default: (props: object) =>
      React.createElement(FlatList, { ...props, testID: "fields" }),
    useReorderableDrag: () => jest.fn(),
    reorderItems: (items: unknown[], from: number, to: number) => {
      const next = [...items];
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    },
  };
});

import { fireEvent, render, screen } from "@testing-library/react-native";
import { TrackDisplayScreen } from "@/components/settings/TrackDisplayScreen";
import { QualityBadge } from "@/components/library/QualityBadge";
import { getPlaybackSettings } from "@/lib/player/playback-settings";

it("keeps all three fields in drag order when a hidden field is enabled", async () => {
  await render(<TrackDisplayScreen />);
  expect(screen.queryByText("File Size")).toBeNull();
  await fireEvent(screen.getByTestId("fields"), "reorder", { from: 2, to: 0 });
  const quality = screen.getByLabelText("Quality, disabled");
  const toggle = quality.queryAll(
    (node) => node.props.accessibilityRole === "switch",
  )[0];
  await fireEvent(toggle, "valueChange", true);
  expect(getPlaybackSettings().nowPlayingLayout).toEqual([
    { id: "quality", enabled: true },
    { id: "format", enabled: true },
    { id: "bitrate", enabled: true },
  ]);
});

it("toggles list badges with a format fallback", async () => {
  await render(
    <>
      <TrackDisplayScreen />
      <QualityBadge track={{ bitsPerSample: 24, sampleRate: 96000 }} />
      <QualityBadge track={{ streamFormat: "flac" }} />
      <QualityBadge track={{}} />
    </>,
  );
  expect(screen.queryByText("FLAC")).toBeNull();
  const toggle = () => screen.getByLabelText("Show Quality Badges");
  await fireEvent(toggle(), "valueChange", true);
  expect(screen.getByText("24-bit / 96 kHz")).toBeTruthy();
  expect(screen.getByText("FLAC")).toBeTruthy();
  await fireEvent(toggle(), "valueChange", false);
  expect(screen.queryByText("24-bit / 96 kHz")).toBeNull();
});

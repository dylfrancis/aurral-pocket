jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: () => "light",
}));
jest.mock("@expo/ui", () => require("@/test-support/expo-ui"));
jest.mock("@/components/settings/SettingsSwitch", () =>
  require("@/test-support/settings-switch"),
);

import { fireEvent, render, screen } from "@testing-library/react-native";
import { TrackDisplayScreen } from "@/components/settings/TrackDisplayScreen";
import { QualityBadge } from "@/components/library/QualityBadge";
import { getPlaybackSettings } from "@/lib/player/playback-settings";

it("selects fields independently and toggles list badges with a format fallback", async () => {
  await render(
    <>
      <TrackDisplayScreen />
      <QualityBadge track={{ bitsPerSample: 24, sampleRate: 96000 }} />
      <QualityBadge track={{ streamFormat: "flac" }} />
      <QualityBadge track={{}} />
    </>,
  );
  expect(screen.queryByText("FLAC")).toBeNull();
  const toggle = (name: string) =>
    fireEvent.press(screen.getByRole("switch", { name }));
  await toggle("Bitrate");
  await toggle("Quality");
  expect(getPlaybackSettings().nowPlayingFields).toEqual(["format", "quality"]);
  await toggle("Show Quality Badges");
  expect(screen.getByText("24-bit / 96 kHz")).toBeTruthy();
  expect(screen.getByText("FLAC")).toBeTruthy();
  await toggle("Show Quality Badges");
  expect(screen.queryByText("24-bit / 96 kHz")).toBeNull();
});

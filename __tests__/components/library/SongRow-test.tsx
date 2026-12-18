jest.mock("react-native-reanimated", () => {
  const React = require("react");
  const { View } = require("react-native");
  const MockAnimatedView = React.forwardRef(function MockAnimatedView(
    props: any,
    ref: any,
  ) {
    return React.createElement(View, { ...props, ref });
  });
  return {
    __esModule: true,
    default: { View: MockAnimatedView },
    useAnimatedStyle: (fn: () => any) => fn(),
    useSharedValue: (val: number) => ({ value: val }),
    useReducedMotion: () => false,
    cancelAnimation: jest.fn(),
    withDelay: jest.fn(),
    withRepeat: jest.fn(),
    withTiming: jest.fn(),
  };
});

jest.mock("@/lib/player/player", () => ({
  useCurrentTrack: jest.fn(() => null),
  usePlaybackState: jest.fn(() => "stopped"),
}));

import React from "react";
import { StyleSheet } from "react-native";
import { render as renderWithoutProviders } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SongRow } from "@/components/library/SongRow";
import { Colors } from "@/constants/theme";
import { useCurrentTrack, usePlaybackState } from "@/lib/player/player";
import type { AlbumTrack } from "@/lib/types/library";

const mockCurrentTrack = useCurrentTrack as jest.Mock;
const mockPlaybackState = usePlaybackState as jest.Mock;

const TRACK: AlbumTrack = {
  id: "77",
  mbid: "track-mbid",
  trackName: "Crazy",
  title: "Crazy",
  trackNumber: 1,
  hasFile: true,
  size: 1024,
  quality: "FLAC",
  artistName: "Aerosmith",
  album: {
    id: "1",
    mbid: "album-mbid",
    artistId: "2",
    artistName: "Aerosmith",
    albumName: "Get a Grip",
    title: "Get a Grip",
    releaseDate: "1993-04-20",
    monitored: false,
    statistics: { trackCount: 15, sizeOnDisk: 1024, percentOfTracks: 1 },
  },
};

// With both marks off the row asks for no favorites; the provider is still
// what the favorites hook reads.
function render(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return renderWithoutProviders(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

function renderRow(track: AlbumTrack = TRACK) {
  return render(
    <SongRow
      track={track}
      markFavorite={false}
      markSaved={false}
      onPress={() => {}}
      onOpenActions={() => {}}
    />,
  );
}

beforeEach(() => {
  mockCurrentTrack.mockReturnValue(null);
  mockPlaybackState.mockReturnValue("stopped");
});

describe("SongRow", () => {
  it("tints the playing song's title, as album rows do", async () => {
    mockCurrentTrack.mockReturnValue({ id: "77" });
    mockPlaybackState.mockReturnValue("playing");

    const { getByText } = await renderRow();

    expect(StyleSheet.flatten(getByText("Crazy").props.style)).toEqual(
      expect.objectContaining({ color: Colors.light.brandStrong }),
    );
  });

  it("keeps the title tinted while paused", async () => {
    mockCurrentTrack.mockReturnValue({ id: "77" });
    mockPlaybackState.mockReturnValue("paused");

    const { getByText } = await renderRow();

    expect(StyleSheet.flatten(getByText("Crazy").props.style)).toEqual(
      expect.objectContaining({ color: Colors.light.brandStrong }),
    );
  });

  it("leaves every other song plain", async () => {
    mockCurrentTrack.mockReturnValue({ id: "78" });
    mockPlaybackState.mockReturnValue("playing");

    const { getByText } = await renderRow();

    expect(StyleSheet.flatten(getByText("Crazy").props.style)).toEqual(
      expect.objectContaining({ color: Colors.light.text }),
    );
  });
});

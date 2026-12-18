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

jest.mock("@/lib/player/player-store", () => ({
  ...jest.requireActual("@/lib/player/player-store"),
  useCurrentTrack: jest.fn(() => null),
}));

import React from "react";
import { StyleSheet } from "react-native";
import { render as renderWithoutProviders } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SearchSongRow } from "@/components/search/SearchSongRow";
import { Colors } from "@/constants/theme";
import { useCurrentTrack } from "@/lib/player/player-store";
import type { LibrarySearchTrack } from "@/lib/types/search";

const mockCurrentTrack = useCurrentTrack as jest.Mock;

const TRACK: LibrarySearchTrack = {
  id: "72",
  title: "Teardrop",
  artistName: "Massive Attack",
  albumTitle: "Mezzanine",
  albumMbid: "album-mbid",
  libraryAlbumId: "30",
  trackMbid: "track-mbid",
  artistMbid: "artist-mbid",
  releaseYear: "1998",
  durationMs: 330_000,
  streamPath: "/library/canonical-stream/30/72",
  coverUrl: null,
};

function renderRow(track: LibrarySearchTrack = TRACK) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return renderWithoutProviders(
    <QueryClientProvider client={client}>
      <SearchSongRow
        track={track}
        onPress={() => {}}
        onOpenActions={() => {}}
      />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mockCurrentTrack.mockReturnValue(null);
});

describe("SearchSongRow", () => {
  it("tints the playing song's title, as album rows do", async () => {
    mockCurrentTrack.mockReturnValue({ id: "72" });

    const { getByText } = await renderRow();

    expect(StyleSheet.flatten(getByText("Teardrop").props.style)).toEqual(
      expect.objectContaining({ color: Colors.light.brandStrong }),
    );
  });

  it("keeps the title tinted while paused, and for a queued copy of the song", async () => {
    // The player holds a Play Next copy under a queue entry ("72#2"), and
    // its displayed track is still the song's own id.
    mockCurrentTrack.mockReturnValue({ id: "72", queueId: "72#2" });

    const { getByText } = await renderRow();

    expect(StyleSheet.flatten(getByText("Teardrop").props.style)).toEqual(
      expect.objectContaining({ color: Colors.light.brandStrong }),
    );
  });

  it("leaves every other song plain", async () => {
    mockCurrentTrack.mockReturnValue({ id: "73" });

    const { getByText } = await renderRow();

    expect(StyleSheet.flatten(getByText("Teardrop").props.style)).toEqual(
      expect.objectContaining({ color: Colors.light.text }),
    );
  });
});

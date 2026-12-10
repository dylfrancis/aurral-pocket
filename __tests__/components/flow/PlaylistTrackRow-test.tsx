jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "light"),
}));

jest.mock("@/hooks/player/use-track-playback", () => ({
  useTrackPlayback: () => ({ isCurrent: true, isPlaying: true }),
}));

jest.mock("@/components/library/SongMarks", () => ({
  SongMarks: () => null,
  useSongMarks: () => ({ favorite: false, saved: false }),
}));

jest.mock("@/components/library/CoverArtImage", () => ({
  CoverArtImage: () => null,
}));

// Reanimated doesn't load under Jest, and the row's colors don't need it.
jest.mock("@/components/library/PlayingBars", () => ({
  PlayingBars: () => null,
}));
jest.mock("@/components/library/SwipeToQueue", () => ({
  SwipeToQueue: ({ children }: { children: React.ReactNode }) => children,
}));

import React from "react";
import { StyleSheet } from "react-native";
import { render, screen } from "@testing-library/react-native";
import { PlaylistTrackRow } from "@/components/flow/PlaylistTrackRow";
import { Colors } from "@/constants/theme";
import type { FlowJob } from "@/lib/types/flow";

const job: FlowJob = {
  id: "job-1",
  playlistType: "static",
  artistName: "Radiohead",
  trackName: "Airbag",
  albumName: "OK Computer",
  artistMbid: null,
  albumMbid: null,
  trackMbid: null,
  status: "done",
  libraryOwned: false,
};

describe("PlaylistTrackRow", () => {
  // The lighter brand green falls below 4.5:1 on the light background.
  it("tints the playing song's title in the green that reads as text", async () => {
    await render(
      <PlaylistTrackRow
        job={job}
        collection={{ kind: "shared", id: "p-1" }}
        position={1}
        highestNumber={1}
      />,
    );

    expect(StyleSheet.flatten(screen.getByText("Airbag").props.style)).toEqual(
      expect.objectContaining({ color: Colors.light.brandStrong }),
    );
  });
});

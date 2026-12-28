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

jest.mock("@/lib/api/library", () => ({
  ...jest.requireActual("@/lib/api/library"),
  getCanonicalAlbumTracks: jest.fn(),
}));

import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { getCanonicalAlbumTracks } from "@/lib/api/library";
import { setPlaybackSettings } from "@/lib/player/playback-settings";
import { StyleSheet } from "react-native";
import { render, screen } from "@testing-library/react-native";
import { PlaylistTrackRow } from "@/components/flow/PlaylistTrackRow";
import { pickLimeAccent } from "@/test-support/accent";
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
  // The accent itself can fall below 4.5:1 on the light background.
  it("tints the playing song's title in the accent's shade that reads as text", async () => {
    const { brandStrong } = pickLimeAccent("light");
    await render(<PlaylistTrackRow job={job} position={1} highestNumber={1} />);

    expect(StyleSheet.flatten(screen.getByText("Airbag").props.style)).toEqual(
      expect.objectContaining({ color: brandStrong }),
    );
  });
});

describe("playlist quality badges", () => {
  const linked = {
    ...job,
    libraryAlbumId: 7,
    libraryTrackId: 42,
    streamFormat: "flac",
  };
  const fetchTracks = jest.mocked(getCanonicalAlbumTracks);

  afterEach(() => {
    fetchTracks.mockReset();
  });

  it("skips library reads when badges are hidden", async () => {
    setPlaybackSettings({ showQualityBadges: false });
    await render(
      <PlaylistTrackRow job={linked} position={1} highestNumber={1} />,
    );
    expect(screen.queryByText("FLAC")).toBeNull();
    expect(fetchTracks).not.toHaveBeenCalled();
  });

  it("shows each file's quality before playback and shares an album request", async () => {
    setPlaybackSettings({ showQualityBadges: true });
    const base = {
      mbid: "",
      trackName: "Airbag",
      title: "Airbag",
      trackNumber: 1,
      size: 1000,
      quality: "flac",
    };
    fetchTracks.mockResolvedValue([
      {
        ...base,
        id: "41",
        hasFile: true,
        bitsPerSample: 16,
        sampleRate: 44100,
      },
      {
        ...base,
        id: "42",
        hasFile: true,
        bitsPerSample: 24,
        sampleRate: 96000,
      },
      {
        ...base,
        id: "43",
        hasFile: false,
        bitsPerSample: 32,
        sampleRate: 48000,
      },
    ]);
    await render(
      <QueryClientProvider client={new QueryClient()}>
        {[42, 41, 43, null].map((libraryTrackId, index) => (
          <PlaylistTrackRow
            key={index}
            job={{ ...linked, id: String(index), libraryTrackId }}
            position={index + 1}
            highestNumber={4}
          />
        ))}
      </QueryClientProvider>,
    );
    expect(await screen.findByText("24-bit / 96 kHz")).toBeTruthy();
    expect(screen.getByText("16-bit / 44.1 kHz")).toBeTruthy();
    expect(screen.getAllByText("FLAC")).toHaveLength(2);
    expect(fetchTracks).toHaveBeenCalledTimes(1);
    expect(fetchTracks).toHaveBeenCalledWith("7");
  });
});

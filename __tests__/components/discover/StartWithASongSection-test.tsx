const mockOpenItem = jest.fn();
jest.mock("@/components/library/TrackActionsSheet", () => ({
  useTrackActions: () => ({
    target: null,
    open: jest.fn(),
    openItem: mockOpenItem,
    close: jest.fn(),
  }),
  TrackActionsSheet: () => null,
}));

const mockStartRadio = jest.fn();
jest.mock("@/hooks/player/use-start-radio", () => ({
  useStartRadio: () => mockStartRadio,
}));

jest.mock("@/hooks/discover/use-explore", () => ({
  useExplore: () => ({
    data: {
      songs: [
        {
          track: {
            id: "42",
            title: "Library Song",
            artist: "Library Artist",
            album: "Library Album",
            streamPath: "/library/stream/7/42",
            streamFormat: "flac",
            quality: "FLAC",
            durationMs: 200000,
            artistMbid: null,
            albumMbid: null,
            trackMbid: null,
            libraryTrackId: 42,
            libraryAlbumId: 7,
            libraryArtistId: null,
            artworkUrl: null,
            artworkSource: "album",
          },
          title: "Library Song",
          artist: "Library Artist",
          image: null,
        },
      ],
    },
  }),
}));

import { fireEvent, render, screen } from "@testing-library/react-native";
import { StartWithASongSection } from "@/components/discover/StartWithASongSection";
import { setAuthToken, setBaseUrl } from "@/lib/api/client";

describe("StartWithASongSection", () => {
  // A song's stream URL needs the server.
  beforeEach(() => {
    setBaseUrl("http://server");
    setAuthToken("token");
  });

  afterEach(() => {
    setBaseUrl("");
    setAuthToken(null);
  });

  it("opens a song's sheet on a long press, and starts its radio on a tap", async () => {
    await render(<StartWithASongSection />);
    const song = screen.getByLabelText(
      "Start radio with Library Song by Library Artist",
    );

    await fireEvent(song, "longPress");
    expect(mockOpenItem).toHaveBeenCalledWith(
      expect.objectContaining({ id: "42", title: "Library Song" }),
      expect.objectContaining({ albumRef: "7" }),
      { title: "Library Song" },
    );
    expect(mockStartRadio).not.toHaveBeenCalled();

    await fireEvent.press(song);
    expect(mockStartRadio).toHaveBeenCalledWith(
      expect.objectContaining({ label: "Library Song" }),
      expect.objectContaining({ id: "42" }),
    );
  });
});

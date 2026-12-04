type Listener = () => void;

jest.mock("@/lib/player/player", () => {
  const failureListeners = new Set<Listener>();
  return {
    clipInPlaceOfQueue: jest.fn(() => null),
    pause: jest.fn(() => Promise.resolve()),
    resume: jest.fn(() => Promise.resolve()),
    playInPlaceOfQueue: jest.fn(() => Promise.resolve()),
    returnToQueue: jest.fn(() => Promise.resolve()),
    useCurrentTrack: jest.fn(() => null),
    usePlaybackState: jest.fn(() => "stopped"),
    useProgress: jest.fn(() => ({ position: 0, duration: 0 })),
    onPlaybackFailed: jest.fn((listener: Listener) => {
      failureListeners.add(listener);
      return () => failureListeners.delete(listener);
    }),
    /** The engine giving up on a stream, as the facade's listeners hear it. */
    emitPlaybackFailed: () =>
      failureListeners.forEach((listener) => listener()),
  };
});

import { renderHook } from "@testing-library/react-native";
import * as Burnt from "burnt";
import { IS_ANDROID } from "@/constants/platform";
import { setAuthToken, setBaseUrl } from "@/lib/api/client";
import * as player from "@/lib/player/player";
import {
  stopReviewPreview,
  toggleReviewPreview,
  useReviewPreviewStatus,
  type ReviewPreview,
} from "@/lib/player/review-preview";

const facade = player as jest.Mocked<typeof player> & {
  emitPlaybackFailed: () => void;
};

const preview: ReviewPreview = {
  jobId: "job-1",
  filename: "Song.flac",
  title: "Song",
  artist: "Artist",
  album: "Album",
  artwork: "https://art.example/artist.jpg",
};

function playedUrl(): string {
  return facade.playInPlaceOfQueue.mock.lastCall![0].url;
}

beforeEach(() => {
  jest.clearAllMocks();
  setBaseUrl("http://server:3001");
  setAuthToken("token");
});

describe("review preview", () => {
  it("plays the staged file through the player, in the queue's place", () => {
    toggleReviewPreview(preview, "idle");

    expect(facade.playInPlaceOfQueue).toHaveBeenCalledWith({
      id: "review-job-1",
      title: "Song",
      artist: "Artist",
      album: "Album",
      duration: 0,
      url: "http://server:3001/api/playlists/staging-stream/job-1?token=token",
      artwork: "https://art.example/artist.jpg",
    });
  });

  it("asks for the FLAC copy of an .m4a only on Android", () => {
    toggleReviewPreview({ ...preview, filename: "Song.m4a" }, "idle");
    if (IS_ANDROID) {
      expect(playedUrl()).toContain("format=flac");
    } else {
      expect(playedUrl()).not.toContain("format=");
    }

    toggleReviewPreview(preview, "idle");
    expect(playedUrl()).not.toContain("format=");
  });

  it("pauses, resumes, and gives the queue back on a tap while loading", () => {
    toggleReviewPreview(preview, "playing");
    expect(facade.pause).toHaveBeenCalledTimes(1);

    toggleReviewPreview(preview, "paused");
    expect(facade.resume).toHaveBeenCalledTimes(1);

    toggleReviewPreview(preview, "loading");
    expect(facade.returnToQueue).toHaveBeenCalledWith("review-job-1");
    expect(facade.playInPlaceOfQueue).not.toHaveBeenCalled();
  });

  it("gives the queue back from the job it names", () => {
    stopReviewPreview("job-1");

    expect(facade.returnToQueue).toHaveBeenCalledWith("review-job-1");
  });

  it.each([
    ["playing", "playing"],
    ["paused", "paused"],
    ["buffering", "loading"],
    ["stopped", "loading"],
  ] as const)(
    "reads the player %s on the job's preview as %s",
    async (state, status) => {
      facade.useCurrentTrack.mockReturnValue({
        id: "review-job-1",
      } as ReturnType<typeof player.useCurrentTrack>);
      facade.usePlaybackState.mockReturnValue(state);

      const { result } = await renderHook(() =>
        useReviewPreviewStatus("job-1"),
      );
      const other = await renderHook(() => useReviewPreviewStatus("job-2"));

      expect(result.current).toBe(status);
      expect(other.result.current).toBe("idle");
    },
  );

  it("says so when a download won't play, and only then", () => {
    toggleReviewPreview(preview, "idle");

    facade.clipInPlaceOfQueue.mockReturnValue("preview-9");
    facade.emitPlaybackFailed();
    expect(Burnt.toast).not.toHaveBeenCalled();

    facade.clipInPlaceOfQueue.mockReturnValue("review-job-1");
    facade.emitPlaybackFailed();
    expect(Burnt.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Couldn't play this download" }),
    );
  });
});

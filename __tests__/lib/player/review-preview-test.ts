type StateListener = (state: string) => void;

jest.mock("@/lib/player/player", () => {
  const stateListeners = new Set<StateListener>();
  return {
    isPlaybackActive: jest.fn(() => false),
    pause: jest.fn(() => Promise.resolve()),
    resume: jest.fn(() => Promise.resolve()),
    resumeAfterHold: jest.fn(() => Promise.resolve()),
    onPlaybackStateChange: jest.fn((listener: StateListener) => {
      stateListeners.add(listener);
      return () => stateListeners.delete(listener);
    }),
    /** Reports an engine state, as the facade's listeners hear it. */
    emitPlaybackState: (state: string) =>
      stateListeners.forEach((listener) => listener(state)),
  };
});

import { act, renderHook } from "@testing-library/react-native";
import * as Burnt from "burnt";
import { IS_ANDROID } from "@/constants/platform";
import { setAuthToken, setBaseUrl, setCustomHeaders } from "@/lib/api/client";
import * as player from "@/lib/player/player";
import {
  stopReviewPreview,
  toggleReviewPreview,
  useReviewPreviewStatus,
} from "@/lib/player/review-preview";
import { audioPlayers, resetFakeAudioPlayers } from "@/test-support/expo-audio";

const facade = player as jest.Mocked<typeof player> & {
  emitPlaybackState: (state: string) => void;
};

function sourceUri(index: number): string {
  const source = audioPlayers[index].source as { uri: string };
  return source.uri;
}

beforeEach(() => {
  jest.clearAllMocks();
  resetFakeAudioPlayers();
  setBaseUrl("http://server:3001");
  setAuthToken("token");
  setCustomHeaders({});
  facade.isPlaybackActive.mockReturnValue(false);
});

afterEach(async () => {
  await act(async () => stopReviewPreview());
});

describe("review preview", () => {
  it("pauses the playing song and plays the staged file beside the queue", async () => {
    facade.isPlaybackActive.mockReturnValue(true);
    setCustomHeaders({ "CF-Access-Client-Id": "id" });

    toggleReviewPreview("job-1", "Song.flac");

    expect(facade.pause).toHaveBeenCalledTimes(1);
    expect(audioPlayers).toHaveLength(1);
    expect(audioPlayers[0].source).toEqual({
      uri: "http://server:3001/api/playlists/staging-stream/job-1?token=token",
      headers: { "CF-Access-Client-Id": "id" },
    });
    expect(audioPlayers[0].play).toHaveBeenCalled();
  });

  it("leaves the song paused once the preview ends", async () => {
    facade.isPlaybackActive.mockReturnValue(true);
    const { result } = await renderHook(() => useReviewPreviewStatus("job-1"));

    await act(async () => toggleReviewPreview("job-1", "Song.flac"));
    expect(result.current).toBe("loading");
    await act(async () =>
      audioPlayers[0].emit({ isLoaded: true, playing: true }),
    );
    expect(result.current).toBe("playing");
    await act(async () =>
      audioPlayers[0].emit({ isLoaded: true, didJustFinish: true }),
    );

    expect(result.current).toBe("idle");
    expect(audioPlayers[0].remove).toHaveBeenCalled();
    expect(facade.resume).not.toHaveBeenCalled();
    expect(facade.resumeAfterHold).not.toHaveBeenCalled();
  });

  it("ends when the player starts anything, the paused song included", async () => {
    const { result } = await renderHook(() => useReviewPreviewStatus("job-1"));
    await act(async () => toggleReviewPreview("job-1", "Song.flac"));
    await act(async () =>
      audioPlayers[0].emit({ isLoaded: true, playing: true }),
    );

    await act(async () => facade.emitPlaybackState("paused"));
    expect(result.current).toBe("playing");
    await act(async () => facade.emitPlaybackState("playing"));

    expect(result.current).toBe("idle");
    expect(audioPlayers[0].remove).toHaveBeenCalled();
  });

  it("pauses, resumes, and gives up on a tap while loading", async () => {
    const { result } = await renderHook(() => useReviewPreviewStatus("job-1"));
    await act(async () => toggleReviewPreview("job-1", "Song.flac"));
    await act(async () =>
      audioPlayers[0].emit({ isLoaded: true, playing: true }),
    );

    await act(async () => toggleReviewPreview("job-1", "Song.flac"));
    expect(audioPlayers[0].pause).toHaveBeenCalled();
    expect(result.current).toBe("paused");
    await act(async () => toggleReviewPreview("job-1", "Song.flac"));
    expect(audioPlayers[0].play).toHaveBeenCalledTimes(2);
    expect(result.current).toBe("playing");

    await act(async () => toggleReviewPreview("job-2", "Other.flac"));
    await act(async () => toggleReviewPreview("job-2", "Other.flac"));
    expect(audioPlayers[1].remove).toHaveBeenCalled();
    expect(result.current).toBe("idle");
  });

  it("plays one preview at a time", async () => {
    const first = await renderHook(() => useReviewPreviewStatus("job-1"));
    await act(async () => toggleReviewPreview("job-1", "Song.flac"));

    await act(async () => toggleReviewPreview("job-2", "Other.flac"));

    expect(audioPlayers[0].remove).toHaveBeenCalled();
    expect(first.result.current).toBe("idle");
    expect(sourceUri(1)).toContain("/staging-stream/job-2?");
  });

  it("stops only the job it names", async () => {
    await act(async () => toggleReviewPreview("job-1", "Song.flac"));

    await act(async () => stopReviewPreview("job-2"));
    expect(audioPlayers[0].remove).not.toHaveBeenCalled();
    await act(async () => stopReviewPreview("job-1"));
    expect(audioPlayers[0].remove).toHaveBeenCalled();
  });

  it("says so when the file won't play", async () => {
    const { result } = await renderHook(() => useReviewPreviewStatus("job-1"));
    await act(async () => toggleReviewPreview("job-1", "Song.flac"));

    await act(async () => audioPlayers[0].emit({ error: "404" }));

    expect(result.current).toBe("idle");
    expect(Burnt.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Couldn't play this download" }),
    );
  });

  it("asks for the FLAC copy of an .m4a only on Android", async () => {
    await act(async () => toggleReviewPreview("job-1", "Song.m4a"));
    await act(async () => toggleReviewPreview("job-2", "Song.flac"));

    if (IS_ANDROID) {
      expect(sourceUri(0)).toContain("format=flac");
    } else {
      expect(sourceUri(0)).not.toContain("format=");
    }
    expect(sourceUri(1)).not.toContain("format=");
  });
});

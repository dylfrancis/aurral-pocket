jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));

import { act, renderHook } from "@testing-library/react-native";
import {
  onTrackStarted,
  playItem,
  playQueueItem,
  previous,
  seekTo,
  setRepeatMode,
  setShuffle,
  togglePlayback,
  useCurrentTrack,
  useHasQueue,
  usePlaybackState,
  usePlaybackStateOf,
  usePlayerModes,
  useProgress,
  useQueue,
} from "@/lib/player/player";
import { PlayerQueue, TrackPlayer } from "react-native-nitro-player";
import { callbackManager } from "react-native-nitro-player/src/hooks/callbackManager";

const queue = PlayerQueue as jest.Mocked<typeof PlayerQueue>;
const player = TrackPlayer as jest.Mocked<typeof TrackPlayer>;
const manager = callbackManager as jest.Mocked<typeof callbackManager>;

const clip = {
  id: "preview-9",
  title: "Idioteque",
  artist: "Radiohead",
  album: "Kid A",
  duration: 0,
  url: "https://preview.example/9.mp3",
  artwork: null,
};

// The facade wires itself into the engine's callback manager once, on the
// first subscription. Capturing what it registered lets the tests play the
// engine's part — same setup as player-test.ts.
let engine: {
  trackChange: Parameters<typeof manager.subscribeToTrackChange>[0];
  progress: Parameters<typeof manager.subscribeToPlaybackProgressChange>[0];
  seek: Parameters<typeof manager.subscribeToSeek>[0];
  stateChange: Parameters<typeof manager.subscribeToPlaybackState>[0];
};

beforeAll(() => {
  onTrackStarted(() => {})();
  expect(manager.subscribeToTrackChange).toHaveBeenCalledTimes(1);
  engine = {
    trackChange: manager.subscribeToTrackChange.mock.calls[0][0],
    progress: manager.subscribeToPlaybackProgressChange.mock.calls[0][0],
    seek: manager.subscribeToSeek.mock.calls[0][0],
    stateChange: manager.subscribeToPlaybackState.mock.calls[0][0],
  };
});

beforeEach(() => {
  jest.clearAllMocks();
  queue.createPlaylist.mockResolvedValue("playlist-1");
});

// This suite gets its own module instance, so this ignore case sees a
// facade that has never played — player-test.ts plays before transport runs.
it("ignores a queue jump before anything has played", async () => {
  await playQueueItem("preview-9");

  expect(player.playSong).not.toHaveBeenCalled();
});

describe("useCurrentTrack", () => {
  it("shows the tapped track as soon as a play starts", async () => {
    const { result } = await renderHook(useCurrentTrack);

    await act(() => playItem(clip));

    expect(result.current?.id).toBe("preview-9");
  });

  it("follows the engine onto the next track", async () => {
    const { result } = await renderHook(useCurrentTrack);

    await act(async () => {
      engine.trackChange({ ...clip, id: "43" }, "skip");
    });

    expect(result.current?.id).toBe("43");
  });

  it("keeps showing the finished track when the queue runs out", async () => {
    const { result } = await renderHook(useCurrentTrack);

    await act(async () => {
      engine.trackChange({ ...clip, id: "42" }, "user_action");
      engine.progress(239.2, 240, false);
      engine.stateChange("paused", undefined);
    });

    expect(result.current?.id).toBe("42");
  });

  it("does not re-render on a progress tick", async () => {
    let renders = 0;
    await renderHook(() => {
      renders += 1;
      return useCurrentTrack();
    });
    await act(async () => {
      engine.trackChange({ ...clip, id: "42" }, "user_action");
    });
    const rendersAfterTrackChange = renders;

    await act(async () => {
      engine.progress(10.2, 240, false);
      engine.progress(11.4, 240, false);
    });

    expect(renders).toBe(rendersAfterTrackChange);
  });
});

describe("usePlaybackState", () => {
  it("follows the engine's state events", async () => {
    const { result } = await renderHook(usePlaybackState);

    await act(async () => {
      engine.stateChange("playing", undefined);
    });
    expect(result.current).toBe("playing");

    await act(async () => {
      engine.stateChange("paused", undefined);
    });
    expect(result.current).toBe("paused");
  });
});

describe("usePlaybackStateOf", () => {
  function row(trackId: string) {
    const renders = jest.fn();
    return renderHook(() => {
      renders();
      return usePlaybackStateOf(trackId);
    }).then(({ result }) => ({ result, renders }));
  }

  it("re-renders only the rows a skip or a pause changes", async () => {
    await act(async () => {
      engine.trackChange({ ...clip, id: "41" }, "user_action");
      engine.stateChange("playing", undefined);
    });
    const left = await row("41");
    const entered = await row("42");
    const other = await row("43");
    expect(left.result.current).toBe("playing");
    [left, entered, other].forEach(({ renders }) => renders.mockClear());

    await act(async () => {
      engine.trackChange({ ...clip, id: "42" }, "skip");
    });

    expect(left.result.current).toBeNull();
    expect(entered.result.current).toBe("playing");
    left.renders.mockClear();

    await act(async () => {
      engine.stateChange("paused", undefined);
    });

    expect(entered.result.current).toBe("paused");
    expect(entered.renders).toHaveBeenCalledTimes(2);
    expect(left.renders).not.toHaveBeenCalled();
    expect(other.renders).not.toHaveBeenCalled();
  });
});

describe("useProgress", () => {
  it("reports position and duration", async () => {
    const { result } = await renderHook(useProgress);

    await act(async () => {
      engine.trackChange({ ...clip, id: "42" }, "user_action");
      engine.progress(30.4, 240, false);
    });

    expect(result.current).toEqual({ position: 30.4, duration: 240 });
  });

  it("renders once per whole second, not once per engine tick", async () => {
    let renders = 0;
    const { result } = await renderHook(() => {
      renders += 1;
      return useProgress();
    });
    await act(async () => {
      engine.trackChange({ ...clip, id: "42" }, "user_action");
      engine.progress(10.1, 240, false);
    });
    const rendersAtTen = renders;

    // Still second 10 — no display change, so no render.
    await act(async () => {
      engine.progress(10.4, 240, false);
      engine.progress(10.8, 240, false);
    });
    expect(renders).toBe(rendersAtTen);

    await act(async () => {
      engine.progress(11.2, 240, false);
    });
    expect(renders).toBe(rendersAtTen + 1);
    expect(result.current.position).toBe(11.2);
  });

  it("resets to the start when the track changes", async () => {
    const { result } = await renderHook(useProgress);
    await act(async () => {
      engine.trackChange({ ...clip, id: "42" }, "user_action");
      engine.progress(120, 240, false);
    });

    await act(async () => {
      engine.trackChange({ ...clip, id: "43" }, "skip");
    });

    expect(result.current.position).toBe(0);
  });

  it("moves to a seek made while paused, which reports no progress", async () => {
    const { result } = await renderHook(useProgress);
    await act(async () => {
      engine.trackChange({ ...clip, id: "42" }, "user_action");
      engine.progress(120, 240, false);
      engine.stateChange("paused", undefined);
    });

    await act(async () => {
      engine.seek(0, 240);
    });

    expect(result.current).toEqual({ position: 0, duration: 240 });
  });

  it("keeps the song's length when it's seeked before it has loaded", async () => {
    const { result } = await renderHook(useProgress);
    await act(async () => {
      engine.trackChange({ ...clip, id: "42", duration: 240 }, "user_action");
      engine.stateChange("paused", undefined);
    });

    await act(async () => {
      engine.seek(37, 0);
    });

    expect(result.current).toEqual({ position: 37, duration: 240 });
  });
});

describe("useQueue", () => {
  it("lists the queued tracks and the one the player is on", async () => {
    const { result } = await renderHook(useQueue);

    await act(() => playItem(clip));

    expect(result.current.items.map((item) => item.id)).toEqual(["preview-9"]);
    expect(result.current.currentId).toBe("preview-9");
  });

  it("moves currentId as the engine advances", async () => {
    const { result } = await renderHook(useQueue);
    await act(() => playItem(clip));

    await act(async () => {
      engine.trackChange({ ...clip, id: "43" }, "end");
    });

    expect(result.current.currentId).toBe("43");
  });
});

describe("useHasQueue", () => {
  it("turns true once something is queued and stays true after it ends", async () => {
    const { result } = await renderHook(useHasQueue);

    await act(() => playItem(clip));
    expect(result.current).toBe(true);

    await act(async () => {
      engine.progress(239.5, 240, false);
      engine.stateChange("paused", undefined);
    });
    expect(result.current).toBe(true);
  });
});

describe("togglePlayback", () => {
  it("pauses while playing and resumes while paused mid-track", async () => {
    await act(() => playItem(clip));
    await act(async () => {
      engine.trackChange(clip, "user_action");
      engine.stateChange("playing", undefined);
    });

    await togglePlayback();
    expect(player.pause).toHaveBeenCalledTimes(1);

    await act(async () => {
      engine.progress(120, 240, false);
      engine.stateChange("paused", undefined);
    });
    player.play.mockClear();
    await togglePlayback();
    expect(player.play).toHaveBeenCalledTimes(1);
    expect(queue.loadPlaylist).toHaveBeenCalledTimes(1);
    expect(player.playSong).not.toHaveBeenCalled();
  });

  const runOuts = [
    {
      platform: "iOS, which reports a plain pause at the end",
      runOut: () => {
        engine.progress(239.5, 240, false);
        engine.stateChange("paused", undefined);
      },
    },
    {
      platform: "Android, which reports the engine stopping",
      runOut: () => {
        engine.progress(239.5, 240, false);
        engine.stateChange("stopped", "end");
      },
    },
  ];

  it.each(runOuts)(
    "restarts the finished track instead of resuming into silence on $platform",
    async ({ runOut }) => {
      await act(() => playItem(clip));
      await act(async () => {
        engine.trackChange(clip, "user_action");
        runOut();
      });
      player.playSong.mockClear();

      await togglePlayback();

      expect(player.playSong).toHaveBeenCalledWith("preview-9", "playlist-1");
    },
  );

  // The engine has let go of the finished track, so a seek sent to it is lost.
  it.each(runOuts)(
    "plays the finished track again from where a scrub left it on $platform",
    async ({ runOut }) => {
      const { result } = await renderHook(useProgress);
      await act(() => playItem(clip));
      await act(async () => {
        engine.trackChange(clip, "user_action");
        runOut();
      });
      expect(result.current).toEqual({ position: 0, duration: 240 });

      await act(() => seekTo(120));
      expect(result.current).toEqual({ position: 120, duration: 240 });
      expect(player.seek).not.toHaveBeenCalled();

      player.playSong.mockClear();
      player.play.mockClear();
      await act(() => togglePlayback());

      expect(player.playSong).toHaveBeenCalledWith("preview-9", "playlist-1");
      expect(player.seek).toHaveBeenCalledWith(120);
      const [loaded] = player.playSong.mock.invocationCallOrder;
      const [sought] = player.seek.mock.invocationCallOrder;
      const [played] = player.play.mock.invocationCallOrder;
      expect(loaded).toBeLessThan(sought);
      expect(sought).toBeLessThan(played);
    },
  );

  it("counts the play from a scrub as a new one, shown from the scrub", async () => {
    const { result } = await renderHook(useProgress);
    await act(() => playItem(clip));
    await act(async () => {
      engine.trackChange(clip, "user_action");
      runOuts[0].runOut();
    });
    await act(() => seekTo(120));
    await act(() => togglePlayback());
    const started: string[] = [];
    const stopListening = onTrackStarted((track) => started.push(track.id));

    await act(async () => {
      engine.trackChange(clip, "user_action");
    });
    stopListening();

    expect(started).toEqual(["preview-9"]);
    expect(result.current).toEqual({ position: 120, duration: 240 });
  });

  it("takes Previous back to the start of a finished track after a scrub", async () => {
    const { result } = await renderHook(useProgress);
    await act(() => playItem(clip));
    await act(async () => {
      engine.trackChange(clip, "user_action");
      runOuts[0].runOut();
    });
    await act(() => seekTo(120));
    // What iOS answers once it has let go of the track.
    player.getState.mockResolvedValueOnce({
      currentTrack: null,
      currentPosition: 0,
      totalDuration: 0,
      currentState: "paused",
      currentPlaylistId: "playlist-1",
      currentIndex: 0,
      currentPlayingType: "playlist",
    });

    await act(() => previous());

    expect(result.current).toEqual({ position: 0, duration: 240 });
    expect(player.skipToPrevious).not.toHaveBeenCalled();
    expect(player.seek).not.toHaveBeenCalled();
  });
});

describe("usePlayerModes", () => {
  it("reflects shuffle and repeat as they are set", async () => {
    const { result } = await renderHook(usePlayerModes);

    await act(() => setShuffle(true));
    expect(result.current).toEqual({ shuffle: true, repeat: "off" });

    await act(() => setRepeatMode("one"));
    expect(result.current).toEqual({ shuffle: true, repeat: "one" });

    await act(() => setShuffle(false));
    expect(result.current).toEqual({ shuffle: false, repeat: "one" });
  });
});

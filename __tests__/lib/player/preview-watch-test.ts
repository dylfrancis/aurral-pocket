type Listener<T extends unknown[] = []> = (...args: T) => void;

jest.mock("@/lib/player/player-log", () => ({ notePlayer: jest.fn() }));

jest.mock("@/lib/player/player", () => {
  const listeners = {
    failed: new Set<Listener>(),
    paused: new Set<Listener>(),
    state: new Set<Listener<[string]>>(),
    progress: new Set<Listener<[object]>>(),
    started: new Set<Listener<[object]>>(),
  };
  const add =
    <T extends unknown[]>(set: Set<Listener<T>>) =>
    (listener: Listener<T>) => {
      set.add(listener);
      return () => set.delete(listener);
    };
  return {
    clipInPlaceOfQueue: jest.fn(() => null),
    controlledDevice: jest.fn(() => null),
    next: jest.fn(() => Promise.resolve()),
    pause: jest.fn(() => Promise.resolve()),
    playInPlaceOfQueue: jest.fn(() => Promise.resolve()),
    returnToQueue: jest.fn(() => Promise.resolve()),
    trackHere: jest.fn(() => null),
    onPlaybackFailed: jest.fn(add(listeners.failed)),
    onListenerPause: jest.fn(add(listeners.paused)),
    onPlaybackStateChange: jest.fn(add(listeners.state)),
    onProgress: jest.fn(add(listeners.progress)),
    onTrackStarted: jest.fn(add(listeners.started)),
    /** The engine giving up on a stream, as the facade's listeners hear it. */
    emitPlaybackFailed: () =>
      listeners.failed.forEach((listener) => listener()),
    /** The listener pausing from the app's own controls. */
    emitListenerPause: () => listeners.paused.forEach((listener) => listener()),
    emitPlaybackState: (state: string) =>
      listeners.state.forEach((listener) => listener(state)),
    /** The engine's report of how far a track has played. */
    emitProgress: (id: string, position: number, isPreview = true) =>
      listeners.progress.forEach((listener) =>
        listener({ track: { id, isPreview }, position, duration: 30 }),
      ),
    /** The engine moving onto a track of the queue. */
    emitTrackStarted: (id: string, isPreview: boolean) =>
      listeners.started.forEach((listener) => listener({ id, isPreview })),
  };
});

import * as Burnt from "burnt";
import * as player from "@/lib/player/player";
import {
  playPreview,
  stopPreview,
  watchPreviews,
} from "@/lib/player/preview-watch";

const facade = player as jest.Mocked<typeof player> & {
  emitPlaybackFailed: () => void;
  emitListenerPause: () => void;
  emitPlaybackState: (state: string) => void;
  emitProgress: (id: string, position: number, isPreview?: boolean) => void;
  emitTrackStarted: (id: string, isPreview: boolean) => void;
};

function clip(id: string) {
  return {
    id,
    title: "Song",
    artist: "Artist",
    album: "Album",
    duration: 0,
    url: "http://server/api/deezer/preview?artist=Artist&track=Song&token=t",
    artwork: null,
  };
}

/** Plays `id` in the queue's place, and has the player hold it there. */
function start(id: string) {
  facade.clipInPlaceOfQueue.mockReturnValue(id);
  facade.trackHere.mockReturnValue({ id } as never);
  void playPreview(clip(id));
}

/** Has the engine move onto `id`, a song of the queue. */
function queueMovesTo(id: string, isPreview = true) {
  facade.trackHere.mockReturnValue({ id, isPreview } as never);
  facade.emitTrackStarted(id, isPreview);
}

const failedToast = {
  title: "Couldn't load preview",
  message: undefined,
  preset: "error",
};

beforeAll(() => watchPreviews());

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  facade.clipInPlaceOfQueue.mockReturnValue(null);
  facade.controlledDevice.mockReturnValue(null);
  facade.trackHere.mockReturnValue(null);
  // A song that plays ends any run of failed clips.
  facade.emitProgress("library-song", 5, false);
});

afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});

describe("a clip in the queue's place", () => {
  it("plays in the queue's place", () => {
    start("clip-1");

    expect(facade.playInPlaceOfQueue).toHaveBeenCalledWith(clip("clip-1"));
  });

  it("gives up with no sound in 5 s, says so and gives the queue back", () => {
    start("clip-2");

    jest.advanceTimersByTime(4_999);
    expect(facade.returnToQueue).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    expect(Burnt.toast).toHaveBeenCalledWith(failedToast);
    expect(facade.returnToQueue).toHaveBeenCalledWith("clip-2");
  });

  it("plays on once a second of its sound has played", () => {
    start("clip-3");

    facade.emitProgress("clip-3", 1);
    jest.advanceTimersByTime(30_000);

    expect(Burnt.toast).not.toHaveBeenCalled();
    expect(facade.returnToQueue).not.toHaveBeenCalled();
  });

  it("gives up on a clip that only flickered into playing", () => {
    start("clip-4");

    facade.emitProgress("clip-4", 0.4);
    // The song it took the place of, reporting late.
    facade.emitProgress("queue-song", 42, false);
    jest.advanceTimersByTime(5_000);

    expect(Burnt.toast).toHaveBeenCalledWith(failedToast);
    expect(facade.returnToQueue).toHaveBeenCalledWith("clip-4");
  });

  it("gives up as soon as the engine stops a clip it was loading", () => {
    start("clip-10");

    // A stream that can't load flickers into playing, then stops.
    facade.emitPlaybackState("buffering");
    facade.emitPlaybackState("playing");
    facade.emitPlaybackState("paused");

    expect(Burnt.toast).toHaveBeenCalledWith(failedToast);
    expect(facade.returnToQueue).toHaveBeenCalledWith("clip-10");
  });

  it("pays no mind to a stop before the clip began loading", () => {
    start("clip-11");

    // The song it took the place of, stopping.
    facade.emitPlaybackState("paused");
    facade.emitPlaybackState("buffering");
    facade.emitPlaybackState("playing");
    facade.emitProgress("clip-11", 1);
    jest.advanceTimersByTime(30_000);

    expect(Burnt.toast).not.toHaveBeenCalled();
    expect(facade.returnToQueue).not.toHaveBeenCalled();
  });

  it("waits on a clip the listener paused before it played, then gives it its time anew", () => {
    start("clip-9");

    facade.emitPlaybackState("buffering");
    facade.emitListenerPause();
    // The engine reports the pause as it would a stream that stopped.
    facade.emitPlaybackState("paused");
    jest.advanceTimersByTime(60_000);
    expect(Burnt.toast).not.toHaveBeenCalled();

    facade.emitPlaybackState("playing");
    jest.advanceTimersByTime(4_999);
    expect(Burnt.toast).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(Burnt.toast).toHaveBeenCalledWith(failedToast);
    expect(facade.returnToQueue).toHaveBeenCalledWith("clip-9");
  });

  it("says so once when the engine fails it, and gives the queue back", () => {
    start("clip-5");

    facade.emitPlaybackState("buffering");
    facade.emitPlaybackFailed();
    // The engine's stop with its error comes too.
    facade.emitPlaybackState("stopped");
    jest.advanceTimersByTime(30_000);

    expect(Burnt.toast).toHaveBeenCalledTimes(1);
    expect(Burnt.toast).toHaveBeenCalledWith(failedToast);
    expect(facade.returnToQueue).toHaveBeenCalledTimes(1);
    expect(facade.returnToQueue).toHaveBeenCalledWith("clip-5");
    expect(facade.next).not.toHaveBeenCalled();
  });

  it("says so and gives the queue back when it can't be started", async () => {
    facade.playInPlaceOfQueue.mockRejectedValueOnce(new Error("engine"));
    facade.clipInPlaceOfQueue.mockReturnValue("clip-6");

    await playPreview(clip("clip-6"));

    expect(Burnt.toast).toHaveBeenCalledWith(failedToast);
    expect(facade.returnToQueue).toHaveBeenCalledWith("clip-6");
    expect(facade.next).not.toHaveBeenCalled();
  });

  it("stays quiet once something else has taken its place", () => {
    start("clip-7");
    facade.clipInPlaceOfQueue.mockReturnValue("review-job-1");
    facade.trackHere.mockReturnValue({ id: "review-job-1" } as never);

    facade.emitPlaybackFailed();
    jest.advanceTimersByTime(5_000);

    expect(Burnt.toast).not.toHaveBeenCalled();
    expect(facade.returnToQueue).not.toHaveBeenCalled();
  });

  it("doesn't time out a clip a controlled device plays", () => {
    facade.controlledDevice.mockReturnValue({
      clientId: "client-1",
      writerId: "writer-1",
      name: "Kitchen",
      kind: "web",
      canSetVolume: true,
      volume: 1,
      reconnecting: false,
    });
    start("clip-8");

    jest.advanceTimersByTime(30_000);

    expect(Burnt.toast).not.toHaveBeenCalled();
  });

  it("stops only a page's own clip, and only while it still plays", () => {
    start("page-a-clip");
    stopPreview("page-b-");
    expect(facade.returnToQueue).not.toHaveBeenCalled();

    facade.clipInPlaceOfQueue.mockReturnValue(null);
    stopPreview("page-a-");
    expect(facade.returnToQueue).not.toHaveBeenCalled();

    start("page-a-clip");
    stopPreview("page-a-");
    expect(facade.returnToQueue).toHaveBeenCalledWith("page-a-clip");
  });
});

describe("a clip in a queue", () => {
  it("moves on to the next song with no sound in 5 s, and says so", () => {
    queueMovesTo("top-1");

    jest.advanceTimersByTime(5_000);

    expect(Burnt.toast).toHaveBeenCalledWith(failedToast);
    expect(facade.next).toHaveBeenCalled();
    expect(facade.returnToQueue).not.toHaveBeenCalled();
  });

  it("moves on when the engine fails it", () => {
    queueMovesTo("top-2");

    facade.emitPlaybackFailed();

    expect(Burnt.toast).toHaveBeenCalledWith(failedToast);
    expect(facade.next).toHaveBeenCalledTimes(1);
  });

  it("pauses at the third clip in a row that fails", () => {
    for (const id of ["top-3", "top-4", "top-5"]) {
      queueMovesTo(id);
      facade.emitPlaybackFailed();
    }

    expect(facade.next).toHaveBeenCalledTimes(2);
    expect(facade.pause).toHaveBeenCalledTimes(1);
  });

  it("leaves a Library song that's slow to start alone", () => {
    queueMovesTo("top-6");
    queueMovesTo("library-song", false);

    jest.advanceTimersByTime(30_000);
    facade.emitPlaybackFailed();

    expect(Burnt.toast).not.toHaveBeenCalled();
    expect(facade.next).not.toHaveBeenCalled();
  });
});

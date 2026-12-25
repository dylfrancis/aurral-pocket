type Listener<T extends unknown[] = []> = (...args: T) => void;

jest.mock("@/lib/player/player-log", () => ({ notePlayer: jest.fn() }));

let mockOffline = false;
jest.mock("@/lib/offline/network", () => ({ isOffline: () => mockOffline }));

jest.mock("@/lib/player/player", () => {
  const listeners = {
    loading: new Set<Listener<[string]>>(),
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
    failPreview: jest.fn(),
    isPlaybackActive: jest.fn(() => true),
    onPreviewLoading: add(listeners.loading),
    onListenerPause: add(listeners.paused),
    onPlaybackStateChange: add(listeners.state),
    onProgress: add(listeners.progress),
    onTrackStarted: add(listeners.started),
    /** The player handing the engine a preview's stream or clip. */
    emitLoading: (entryId: string) =>
      listeners.loading.forEach((listener) => listener(entryId)),
    /** The listener pausing from the app's own controls. */
    emitListenerPause: () => listeners.paused.forEach((listener) => listener()),
    emitPlaybackState: (state: string) =>
      listeners.state.forEach((listener) => listener(state)),
    /** The engine's report of how far a track has played. */
    emitProgress: (id: string, position: number) =>
      listeners.progress.forEach((listener) =>
        listener({ track: { id }, position, duration: 240 }),
      ),
    /** The engine moving onto a track of the queue. */
    emitTrackStarted: (id: string) =>
      listeners.started.forEach((listener) => listener({ id })),
  };
});

import * as player from "@/lib/player/player";
import { watchPreviews } from "@/lib/player/preview-watch";

const facade = player as jest.Mocked<typeof player> & {
  emitLoading: (entryId: string) => void;
  emitListenerPause: () => void;
  emitPlaybackState: (state: string) => void;
  emitProgress: (id: string, position: number) => void;
  emitTrackStarted: (id: string) => void;
};

beforeAll(() => watchPreviews());

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  facade.isPlaybackActive.mockReturnValue(true);
  // Lets go of the last test's preview.
  facade.emitTrackStarted("library-song");
});

afterEach(() => {
  mockOffline = false;
  jest.clearAllTimers();
  jest.useRealTimers();
});

it("gives up on a preview with no sound in 8 s", () => {
  facade.emitLoading("song");

  jest.advanceTimersByTime(7_999);
  expect(facade.failPreview).not.toHaveBeenCalled();

  jest.advanceTimersByTime(1);
  expect(facade.failPreview).toHaveBeenCalledTimes(1);
  expect(facade.failPreview).toHaveBeenCalledWith("song");
});

it("leaves one alone once a second of it has played", () => {
  facade.emitLoading("song");

  facade.emitProgress("song", 1);
  jest.advanceTimersByTime(60_000);

  expect(facade.failPreview).not.toHaveBeenCalled();
});

it("gives up on one that only flickered into playing", () => {
  facade.emitLoading("song");

  facade.emitProgress("song", 0.4);
  // The song before it, reporting late.
  facade.emitProgress("last-song", 42);
  jest.advanceTimersByTime(8_000);

  expect(facade.failPreview).toHaveBeenCalledWith("song");
});

it("gives a song's clip its own 8 s once its stream has failed", () => {
  facade.emitLoading("song");
  jest.advanceTimersByTime(8_000);

  facade.emitLoading("song");
  jest.advanceTimersByTime(7_999);
  expect(facade.failPreview).toHaveBeenCalledTimes(1);
  jest.advanceTimersByTime(1);
  expect(facade.failPreview).toHaveBeenCalledTimes(2);
});

it("lets go of one the player has moved on from", () => {
  facade.emitLoading("song");

  facade.emitTrackStarted("next-song");
  jest.advanceTimersByTime(60_000);

  expect(facade.failPreview).not.toHaveBeenCalled();
});

it("waits on one the listener paused, then gives it its time anew", () => {
  facade.emitLoading("song");
  jest.advanceTimersByTime(5_000);

  facade.emitListenerPause();
  facade.emitPlaybackState("paused");
  jest.advanceTimersByTime(60_000);
  expect(facade.failPreview).not.toHaveBeenCalled();

  facade.emitPlaybackState("buffering");
  jest.advanceTimersByTime(7_999);
  expect(facade.failPreview).not.toHaveBeenCalled();
  jest.advanceTimersByTime(1);
  expect(facade.failPreview).toHaveBeenCalledWith("song");
});

it("waits on one paused outside the app, as from the lock screen", () => {
  facade.emitLoading("song");
  facade.isPlaybackActive.mockReturnValue(false);

  jest.advanceTimersByTime(60_000);
  expect(facade.failPreview).not.toHaveBeenCalled();

  facade.isPlaybackActive.mockReturnValue(true);
  facade.emitPlaybackState("playing");
  jest.advanceTimersByTime(8_000);
  expect(facade.failPreview).toHaveBeenCalledWith("song");
});

it("waits out a lost connection", () => {
  facade.emitLoading("song");
  mockOffline = true;

  jest.advanceTimersByTime(20_000);
  expect(facade.failPreview).not.toHaveBeenCalled();

  mockOffline = false;
  jest.advanceTimersByTime(8_000);
  expect(facade.failPreview).toHaveBeenCalledWith("song");
});

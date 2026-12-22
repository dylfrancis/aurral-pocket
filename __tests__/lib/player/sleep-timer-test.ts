jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

import { act, renderHook } from "@testing-library/react-native";
import { setAuthToken, setBaseUrl } from "@/lib/api/client";
import {
  addItemsToQueue,
  addSleepMinutes,
  forgetQueue,
  onTrackStarted,
  playQueueFrom,
  setRepeatMode,
  sleepAfter,
  sleepAtSongEnd,
  sleepAtSourceEnd,
  turnOffSleepTimer,
  useSleepSource,
  useSleepTimer,
} from "@/lib/player/player";
import type { PlayerTrack } from "@/lib/player/track-item";
import { TrackPlayer, type TrackItem } from "react-native-nitro-player";
import { callbackManager } from "react-native-nitro-player/src/hooks/callbackManager";

const player = TrackPlayer as jest.Mocked<typeof TrackPlayer>;
const manager = callbackManager as jest.Mocked<typeof callbackManager>;

const dummy = {
  albumTitle: "Dummy",
  artistName: "Portishead",
  coverPath: null,
  artworkUrl: null,
  albumMbid: "mb-dummy",
  artistMbid: null,
};
const playlist = { ...dummy, albumMbid: null, playlistId: "pl-1" };
const favorites = { ...dummy, albumMbid: null };

function song(id: string, more: Partial<PlayerTrack> = {}): PlayerTrack {
  return {
    id,
    title: `Song ${id}`,
    artist: "Portishead",
    album: "Dummy",
    duration: 300,
    url: `https://test.example/api/library/stream/12/${id}?token=t`,
    artwork: null,
    streamPath: `/library/stream/12/${id}`,
    coverPath: null,
    trackMbid: null,
    artistMbid: null,
    albumMbid: null,
    favorite: null,
    audioFormat: "FLAC",
    ...more,
  };
}

const songs = [song("1"), song("2"), song("3")];
let trackChange: (track: TrackItem) => void;
let sleepTimerEnded: () => void;

beforeAll(() => {
  setBaseUrl("https://test.example");
  setAuthToken("t");
  onTrackStarted(() => {});
  trackChange = manager.subscribeToTrackChange.mock.calls[0][0] as never;
  sleepTimerEnded = player.onSleepTimerEnd.mock.calls[0][0];
});

beforeEach(() => jest.clearAllMocks());

afterEach(async () => {
  await act(async () => {
    await setRepeatMode("off");
    await forgetQueue();
  });
});

const moveTo = (id: string) =>
  act(async () => trackChange(song(id) as unknown as TrackItem));

async function play(
  items: PlayerTrack[] = songs,
  context: Parameters<typeof playQueueFrom>[2] = dummy,
) {
  await act(() =>
    playQueueFrom(items, items[0].id, context, { shuffle: false }),
  );
  await moveTo(items[0].id);
}

const timer = async () => (await renderHook(useSleepTimer)).result;
const source = async () => (await renderHook(useSleepSource)).result.current;
/** The songs the engine was told to stop after, one for each time. */
const stopsAfter = () => player.sleepAtTrackEnd.mock.calls.map(([id]) => id);

describe("a time", () => {
  beforeEach(() => jest.useFakeTimers({ now: 1_000_000 }));
  afterEach(() => jest.useRealTimers());

  it("fades out over its last 10 seconds, and more time adds to what's left", async () => {
    const running = await timer();
    await act(async () => sleepAfter(30));
    expect(player.sleepAfter).toHaveBeenLastCalledWith(1800, 10);

    jest.setSystemTime(1_000_000 + 10 * 60_000);
    await act(async () => addSleepMinutes(5));

    expect(player.sleepAfter).toHaveBeenLastCalledWith(1500, 10);
    expect(running.current).toEqual({
      until: "time",
      endsAt: 1_000_000 + 35 * 60_000,
    });
  });
});

it("is gone once it's turned off, once it has stopped the music, and at sign-out", async () => {
  await play();
  const running = await timer();
  await act(async () => sleepAtSongEnd());
  expect(running.current).toEqual({ until: "song" });
  await act(async () => turnOffSleepTimer());
  expect(running.current).toBeNull();
  expect(player.clearSleepTimer).toHaveBeenCalledTimes(1);

  await act(async () => sleepAfter(5));
  await act(async () => sleepTimerEnded());
  expect(running.current).toBeNull();

  await act(async () => sleepAfter(5));
  await act(() => forgetQueue());
  expect(running.current).toBeNull();
  expect(player.clearSleepTimer).toHaveBeenCalledTimes(2);
});

it("shows no timer the engine refused", async () => {
  const running = await timer();
  player.sleepAfter.mockRejectedValueOnce(new Error("not ready"));
  await act(async () => sleepAfter(5));
  expect(running.current).toBeNull();
});

describe("the end of an album or playlist", () => {
  it("is offered by what the queue plays, but not where nothing ends", async () => {
    await play();
    expect(await source()).toBe("album");
    await play(songs, playlist);
    expect(await source()).toBe("playlist");
    await play(songs, favorites);
    expect(await source()).toBeNull();
    await play([song("1")]);
    expect(await source()).toBeNull();
  });

  it("is its last song's, before Autoplay's, wherever the queue is", async () => {
    await play([...songs, song("9", { autoplay: true })]);
    await act(async () => sleepAtSourceEnd());
    await moveTo("2");
    expect(stopsAfter()).toEqual(["3"]);
  });

  it("follows the queue as it changes", async () => {
    await play();
    await moveTo("3");
    await act(async () => sleepAtSourceEnd());
    expect(stopsAfter()).toEqual(["3"]);

    await act(() => addItemsToQueue([song("4")], dummy));
    expect(stopsAfter()).toEqual(["3", "4"]);

    const running = await timer();
    await play([song("5"), song("6")], playlist);
    expect(stopsAfter().at(-1)).toBe("6");
    expect(running.current).toEqual({ until: "playlist" });
  });

  it("is the song's on Repeat One, which never gets past it", async () => {
    await play();
    await act(async () => sleepAtSourceEnd());
    await act(() => setRepeatMode("one"));
    expect(stopsAfter()).toEqual(["3", "1"]);
    await moveTo("2");
    expect(stopsAfter().at(-1)).toBe("2");
    await act(() => setRepeatMode("off"));
    expect(stopsAfter().at(-1)).toBe("3");
  });

  it("becomes the song's once Autoplay's songs play", async () => {
    await play([...songs, song("9", { autoplay: true })]);
    const running = await timer();
    await act(async () => sleepAtSourceEnd());
    await moveTo("9");
    expect(running.current).toEqual({ until: "song" });
    expect(stopsAfter().at(-1)).toBeUndefined();
  });
});

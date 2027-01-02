jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

import { fetch } from "expo/fetch";
import { connectDlna, leaveDlna } from "@/lib/player/dlna-playback";
import {
  remotePlayerShown,
  seekTo,
  playerHere,
  addItemsToQueue,
  forgetQueue,
  leaveCastDevice,
  lookForCastDevices,
  next,
  onCastFailed,
  onTrackStarted,
  pause,
  playOnCastDevice,
  playQueueFrom,
  resume,
  setGoogleCast,
  setRepeatMode,
} from "@/lib/player/player";
import { IS_ANDROID } from "@/constants/platform";
import { setAuthToken, setBaseUrl } from "@/lib/api/client";
import type { PlayerTrack } from "@/lib/player/track-item";
import { connectCastDevice } from "@/modules/cast-devices";
import { Cast, TrackPlayer, type TrackItem } from "react-native-nitro-player";
import { callbackManager } from "react-native-nitro-player/src/hooks/callbackManager";

const connectDevice = jest.mocked(connectCastDevice);
const cast = Cast as jest.Mocked<typeof Cast>;
const player = TrackPlayer as jest.Mocked<typeof TrackPlayer>;
const manager = callbackManager as jest.Mocked<typeof callbackManager>;

const dummy = {
  albumTitle: "Dummy",
  artistName: "Portishead",
  coverPath: null,
  artworkUrl: null,
  albumMbid: null,
  artistMbid: null,
};

function song(id: string): PlayerTrack {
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
  };
}

const started = jest.fn();
const failed = jest.fn();
let trackChange: (track: TrackItem) => void;
let progress: (position: number, duration: number) => void;
let state: Parameters<typeof manager.subscribeToPlaybackState>[0];
let castStateChange: () => void;
let needsCastUrls: (tracks: TrackItem[]) => void;
let sleepTimerEnd: () => void;

beforeAll(() => {
  setBaseUrl("https://test.example");
  setAuthToken("t");
  onTrackStarted(started);
  onCastFailed(failed);
  trackChange = manager.subscribeToTrackChange.mock.calls[0][0] as never;
  progress = manager.subscribeToPlaybackProgressChange.mock
    .calls[0][0] as never;
  state = manager.subscribeToPlaybackState.mock.calls[0][0];
  castStateChange = cast.onCastStateChange.mock.calls[0][0] as never;
  needsCastUrls = cast.onTracksNeedCastUrls.mock.calls[0][0];
  sleepTimerEnd = player.onSleepTimerEnd.mock.calls[0][0];
});

const engineTrack = (id: string) => song(id) as unknown as TrackItem;

function setCasting(on: boolean): void {
  cast.isCasting.mockReturnValue(on);
  cast.getCastState.mockReturnValue(on ? "connected" : "not_connected");
  cast.getCastDeviceName.mockReturnValue(on ? "Kitchen" : null);
}

/** The ids the device was last given URLs for. */
const castIds = () => Object.keys(cast.setCastUrls.mock.lastCall?.[0] ?? {});

/** The URLs' answer lands, once the server's address at home is looked for. */
const settle = () => jest.advanceTimersByTimeAsync(0);

beforeEach(async () => {
  jest.useFakeTimers();
  setCasting(false);
  castStateChange();
  await playQueueFrom([song("1"), song("2")], "1", dummy, { shuffle: false });
  trackChange(engineTrack("1"));
  state("playing");
  progress(100, 300);
  jest.clearAllMocks();
});

afterEach(async () => {
  await setRepeatMode("off");
  await forgetQueue();
  jest.useRealTimers();
});

function connect(): void {
  setCasting(true);
  castStateChange();
}

it("carries the play over to the device and back, paused, without counting a new one", async () => {
  connect();
  needsCastUrls([engineTrack("1")]);
  await settle();
  expect(castIds()).toEqual(["1", "2"]);
  // Android reports the track again from each side.
  trackChange(engineTrack("1"));
  state("playing");
  progress(130, 300);

  // It can report it before the move itself.
  setCasting(false);
  trackChange(engineTrack("1"));
  castStateChange();
  state("paused");

  expect(started).not.toHaveBeenCalled();
  await resume();
  expect(player.seek).toHaveBeenLastCalledWith(130);
});

function leave(): void {
  setCasting(false);
  castStateChange();
  state("paused");
}

it("plays on when the listener moves to another device or back to the phone", async () => {
  connect();
  state("playing");
  progress(130, 300);

  // The engine goes through the phone, paused, on its way to another device.
  connectDevice.mockImplementationOnce(async () => {
    leave();
    expect(player.play).not.toHaveBeenCalled();
    connect();
    return true;
  });
  await playOnCastDevice("office");
  expect(player.play).toHaveBeenCalledTimes(1);
  // The new device starts over unless it's told where the song was.
  state("playing");
  progress(0, 300);
  expect(player.seek).toHaveBeenLastCalledWith(130);

  await leaveCastDevice();
  leave();
  expect(player.play).toHaveBeenCalledTimes(2);
});

it("plays on from where a device it follows again was paused", async () => {
  state("paused");
  connect();
  progress(155, 300);

  await resume();
  expect(player.seek).not.toHaveBeenCalled();
  expect(player.play).toHaveBeenCalledTimes(1);
});

it("sends a device that has only started the song to where the phone was", async () => {
  state("paused");
  connect();
  progress(0, 300);

  await resume();
  expect(player.seek).toHaveBeenLastCalledWith(100);
});

it("keeps the device's queue up to date with the phone's", async () => {
  connect();
  await addItemsToQueue([song("3")], dummy);
  await settle();
  expect(castIds()).toEqual(["1", "2", "3"]);

  // Songs added while paused there must not end its queue early.
  state("paused");
  await pause();
  await addItemsToQueue([song("4")], dummy);
  await settle();
  expect(castIds()).toEqual(["1", "2", "3", "4"]);
});

it("gives a device still playing from before a relaunch time to say so", async () => {
  state("paused");
  connect();
  needsCastUrls([engineTrack("1")]);
  await settle();
  // iOS's engine waits by itself.
  expect(cast.setCastUrls).toHaveBeenCalledTimes(IS_ANDROID ? 0 : 1);

  await jest.advanceTimersByTimeAsync(2_000);
  expect(castIds()).toEqual(["1", "2"]);
});

it("plays on from the queue's end, which leaves the device with nothing loaded", async () => {
  connect();
  trackChange(engineTrack("2"));
  state("playing");
  progress(299, 300);
  state("stopped");
  await addItemsToQueue([song("3")], dummy);

  await next();

  expect(player.playSong).toHaveBeenCalledWith("3", expect.anything());
  expect(player.skipToNext).not.toHaveBeenCalled();
});

it("starts the queue over on the device when it repeats", async () => {
  connect();
  await setRepeatMode("all");
  trackChange(engineTrack("2"));
  state("playing");
  progress(299, 300);

  state("stopped");
  await jest.advanceTimersByTimeAsync(0);

  expect(player.playSong).toHaveBeenCalledWith("1", expect.anything());
});

it("doesn't start a repeated queue over once a sleep timer stopped it", async () => {
  connect();
  await setRepeatMode("all");
  trackChange(engineTrack("2"));
  state("playing");
  progress(299, 300);

  sleepTimerEnd();
  state("stopped");
  await jest.advanceTimersByTimeAsync(0);

  expect(player.playSong).not.toHaveBeenCalled();
});

it("says when the device never starts playing", () => {
  connect();
  state("buffering");
  jest.advanceTimersByTime(20_000);
  expect(failed).toHaveBeenCalledWith("Kitchen");

  setCasting(false);
  castStateChange();
  failed.mockClear();
  state("playing");
  connect();
  state("playing");
  jest.advanceTimersByTime(20_000);
  expect(failed).not.toHaveBeenCalled();
});

it("leaves the device at sign-out", async () => {
  connect();
  await forgetQueue();
  expect(cast.endCastSession).toHaveBeenCalledTimes(1);
});

it("starts Google's SDK only while Cast is on, and stops the device when it's turned off", async () => {
  await lookForCastDevices();
  expect(cast.configure).not.toHaveBeenCalled();

  await setGoogleCast(true);
  expect(cast.configure).toHaveBeenCalledTimes(1);
  connect();

  await setGoogleCast(false);
  expect(cast.endCastSession).toHaveBeenCalledTimes(1);
  await lookForCastDevices();
  expect(cast.configure).toHaveBeenCalledTimes(1);
});

describe("DLNA output", () => {
  const device = {
    name: "Living room",
    endpoint: "http://192.168.1.2/control",
    service: "urn:schemas-upnp-org:service:AVTransport:1",
  };
  let status = "PLAYING";
  const actions: string[] = [];
  beforeEach(() => {
    actions.length = 0;
    status = "PLAYING";
    jest.mocked(fetch).mockImplementation(async (_url, init) => {
      const action = String(init?.body).match(/<u:(\w+)/)?.[1];
      if (action) actions.push(action);
      return {
        ok: true,
        text: async () =>
          `<response><CurrentTransportState>${status}</CurrentTransportState><RelTime>00:04:59</RelTime><TrackDuration>00:05:00</TrackDuration></response>`,
      } as Awaited<ReturnType<typeof fetch>>;
    });
  });
  afterEach(() => {
    jest.mocked(fetch).mockReset();
  });
  it("moves a playing queue to a renderer, controls it and returns it to the phone", async () => {
    expect(await connectDlna(device)).toBe(true);
    expect(actions).toEqual(["SetAVTransportURI", "Play", "Seek"]);
    expect(remotePlayerShown()?.anchor.position).toBe(100);
    await pause();
    await seekTo(45);
    await resume();
    await next();
    expect(remotePlayerShown()?.track?.id).toBe("2");
    await leaveDlna();
    expect(actions).toContain("Pause");
    expect(actions.at(-1)).toBe("Stop");
    expect(remotePlayerShown()).toBeNull();
    expect(playerHere().currentIndex).toBe(1);
  });
  it("advances once when the renderer finishes a song", async () => {
    await connectDlna(device);
    await jest.advanceTimersByTimeAsync(2000);
    status = "STOPPED";
    await jest.advanceTimersByTimeAsync(2000);
    expect(remotePlayerShown()?.track?.id).toBe("2");
    expect(actions.filter((a) => a === "Play")).toHaveLength(2);
  });
  it("keeps local controls after a rejected transfer", async () => {
    jest.mocked(fetch).mockRejectedValueOnce(new Error("offline"));
    expect(await connectDlna(device)).toBe(false);
    expect(remotePlayerShown()).toBeNull();
    expect(player.play).toHaveBeenCalled();
  });
});

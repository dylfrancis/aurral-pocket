/**
 * A stand-in for expo-audio's player. Each player made joins `audioPlayers`,
 * and a test reports its native status by hand with `emit`.
 */
import type { AudioSource, AudioStatus } from "expo-audio";

type StatusListener = (status: AudioStatus) => void;

export type FakeAudioPlayer = {
  source: AudioSource;
  play: jest.Mock;
  pause: jest.Mock;
  remove: jest.Mock;
  addListener: jest.Mock;
  /** Reports a status, as the native player does on every change. */
  emit: (status: Partial<AudioStatus>) => void;
};

const IDLE_STATUS: AudioStatus = {
  id: "",
  currentTime: 0,
  playbackState: "",
  timeControlStatus: "",
  reasonForWaitingToPlay: "",
  mute: false,
  duration: 0,
  playing: false,
  loop: false,
  didJustFinish: false,
  isBuffering: false,
  isLoaded: false,
  playbackRate: 1,
  shouldCorrectPitch: true,
  isLive: false,
  currentOffsetFromLive: null,
  error: null,
};

/** Every player made since the last reset, oldest first. */
export const audioPlayers: FakeAudioPlayer[] = [];

export function resetFakeAudioPlayers(): void {
  audioPlayers.length = 0;
}

export function createAudioPlayer(source: AudioSource): FakeAudioPlayer {
  const listeners = new Set<StatusListener>();
  const player: FakeAudioPlayer = {
    source,
    play: jest.fn(),
    pause: jest.fn(),
    remove: jest.fn(),
    addListener: jest.fn((_event: string, listener: StatusListener) => {
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    }),
    emit: (status) => {
      listeners.forEach((listener) => listener({ ...IDLE_STATUS, ...status }));
    },
  };
  audioPlayers.push(player);
  return player;
}

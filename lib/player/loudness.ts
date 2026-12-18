import { Platform } from "react-native";
import { IS_ANDROID } from "@/constants/platform";
import { getStreamLoudness } from "@/lib/api/loudness";
import { createListeners } from "@/lib/listeners";
import type { PlaybackSettings } from "@/lib/player/playback-settings";

/** The web player's target. */
const TARGET_LUFS = -14;
/**
 * Covers tracks down to -20 LUFS. Past that, the limiter would flatten too much
 * of a dynamic recording.
 */
const MOST_TURNED_UP_DB = 6;

/** The engine's Android effect for it came in Android 9. */
export const CAN_TURN_UP_QUIET_TRACKS = !(
  IS_ANDROID && Number(Platform.Version) < 28
);

export type Leveling = { turnDown: boolean; turnUp: boolean };

/** Null when neither switch levels anything. */
export function levelingChoice({
  levelLoudTracks,
  turnUpQuietTracks,
}: Pick<
  PlaybackSettings,
  "levelLoudTracks" | "turnUpQuietTracks"
>): Leveling | null {
  const turnUp = turnUpQuietTracks && CAN_TURN_UP_QUIET_TRACKS;
  return levelLoudTracks || turnUp
    ? { turnDown: levelLoudTracks, turnUp }
    : null;
}

/**
 * The share of full volume that brings a track to the target, as far as the
 * switches allow. Above 1 turns it up.
 */
export function levelingGain(
  lufs: number,
  { turnDown, turnUp }: Leveling,
): number {
  const gain = 10 ** ((TARGET_LUFS - lufs) / 20);
  const most = turnUp ? 10 ** (MOST_TURNED_UP_DB / 20) : 1;
  return Math.min(most, turnDown ? gain : Math.max(1, gain));
}

/** Aurral's answers by stream path: a measurement, or null for none. */
const measured = new Map<string, number | null>();
const asking = new Map<string, AbortController>();
const measuredListeners = createListeners<[streamPath: string, lufs: number]>();

/** Undefined until Aurral has answered for the path. */
export function knownLoudness(streamPath: string): number | null | undefined {
  return measured.get(streamPath);
}

/**
 * Stops asking about any path not given. A failed request is asked again the
 * next time its path is given.
 */
export function askLoudness(streamPaths: string[]): void {
  const wanted = new Set(streamPaths);
  for (const [streamPath, controller] of asking) {
    if (wanted.has(streamPath)) continue;
    controller.abort();
    asking.delete(streamPath);
  }
  for (const streamPath of wanted) {
    if (measured.has(streamPath) || asking.has(streamPath)) continue;
    const controller = new AbortController();
    asking.set(streamPath, controller);
    getStreamLoudness(streamPath, controller.signal)
      .then((lufs) => {
        if (controller.signal.aborted) return;
        measured.set(streamPath, lufs);
        if (lufs !== null) {
          measuredListeners.emit(streamPath, lufs);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (asking.get(streamPath) === controller) asking.delete(streamPath);
      });
  }
}

/** Hear each measurement as Aurral sends it. Returns unsubscribe. */
export function onLoudnessMeasured(
  listener: (streamPath: string, lufs: number) => void,
): () => void {
  return measuredListeners.add(listener);
}

/**
 * Leaving an account drops what's known: on another server, a stream path
 * names another file.
 */
export function forgetLoudness(): void {
  asking.forEach((controller) => controller.abort());
  asking.clear();
  measured.clear();
}

/** Aurral replaced the path's file, so it's asked again. */
export function forgetLoudnessOf(streamPath: string): void {
  asking.get(streamPath)?.abort();
  asking.delete(streamPath);
  measured.delete(streamPath);
}

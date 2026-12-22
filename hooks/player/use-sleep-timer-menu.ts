import { useCallback, useSyncExternalStore } from "react";
import type { SleepChoices } from "@/components/player/sleep-timer-types";
import { useDateTimeFormat } from "@/hooks/use-date-time-format";
import { IS_IOS } from "@/constants/platform";
import { formatTime } from "@/lib/date-time";
import {
  sleepAfter,
  sleepAtSongEnd,
  sleepAtSourceEnd,
  useCastDeviceName,
  useQueue,
  useSleepSource,
  useSleepTimer,
} from "@/lib/player/player";
import type { PlayerTrack } from "@/lib/player/track-item";

const MINUTE_MS = 60_000;
const PRESET_MINUTES = [5, 10, 15, 30, 45, 60];

const UNTIL_LABEL = {
  song: "End of Song",
  album: "End of Album",
  playlist: "End of Playlist",
};

/** When the timer can stop, for the menus that set it. */
export function useSleepChoices(onCustom: () => void): SleepChoices {
  const source = useSleepSource();
  return [
    [
      { key: "song", label: UNTIL_LABEL.song, onPress: sleepAtSongEnd },
      ...(source
        ? [
            {
              key: "source",
              label: UNTIL_LABEL[source],
              onPress: sleepAtSourceEnd,
            },
          ]
        : []),
    ],
    PRESET_MINUTES.map((minutes) => ({
      key: `${minutes}`,
      label: minutes === 60 ? "1 Hour" : `${minutes} Minutes`,
      onPress: () => sleepAfter(minutes),
    })),
    [{ key: "custom", label: "Custom…", onPress: onCustom }],
  ];
}

/** Calls back as each minute of the time left runs out. */
function followMinutes(endsAt: number, onChange: () => void): () => void {
  let timeout: ReturnType<typeof setTimeout>;
  const wait = () => {
    const leftMs = endsAt - Date.now();
    if (leftMs <= 0) return;
    timeout = setTimeout(
      () => {
        onChange();
        wait();
      },
      leftMs % MINUTE_MS || MINUTE_MS,
    );
  };
  wait();
  return () => clearTimeout(timeout);
}

function useMinutesLeft(endsAt: number | null): number {
  const subscribe = useCallback(
    (onChange: () => void) =>
      endsAt === null ? () => {} : followMinutes(endsAt, onChange),
    [endsAt],
  );
  const read = () =>
    endsAt === null
      ? 0
      : Math.max(0, Math.ceil((endsAt - Date.now()) / MINUTE_MS));
  return useSyncExternalStore(subscribe, read, read);
}

/**
 * When a time stops the music. iOS suspends the app while it casts, so the
 * speaker is told ahead to stop after the song playing by then.
 */
export function useStopTimeLabel(): (endsAt: number) => string {
  useDateTimeFormat();
  const waitsForSong = useCastDeviceName() !== null && IS_IOS;
  return (endsAt) => {
    const at = formatTime(new Date(endsAt), {
      hour: "numeric",
      minute: "2-digit",
    });
    return waitsForSong ? `Stops after the song at ${at}` : `Stops at ${at}`;
  };
}

export type RunningSleepTimer = {
  /** The time left, or what it stops after. */
  label: string;
  accessibilityLabel: string;
  /** When the music stops, in full. */
  heading: string;
  canAddTime: boolean;
};

/** The running timer in words, a minute at a time. Null while it's off. */
export function useRunningSleepTimer(
  track: PlayerTrack | null,
): RunningSleepTimer | null {
  const timer = useSleepTimer();
  const album = useQueue().album;
  const casting = useCastDeviceName() !== null;
  const stopTimeLabel = useStopTimeLabel();
  const minutes = useMinutesLeft(timer?.until === "time" ? timer.endsAt : null);
  if (!timer) return null;
  // Out of time while an iPhone casts, it waits for the song to end.
  if (timer.until === "time" && (minutes > 0 || !casting)) {
    const left = Math.max(1, minutes);
    return {
      label: `${left} min`,
      accessibilityLabel: `Sleep timer, ${left} ${left === 1 ? "minute" : "minutes"} left`,
      heading: stopTimeLabel(timer.endsAt),
      canAddTime: true,
    };
  }
  const until = timer.until === "time" ? "song" : timer.until;
  const stopsAfter = until === "song" ? track?.title : album?.albumTitle;
  return {
    label: UNTIL_LABEL[until],
    accessibilityLabel: `Sleep timer, ${UNTIL_LABEL[until]}`,
    heading: stopsAfter ? `Stops after “${stopsAfter}”` : UNTIL_LABEL[until],
    canAddTime: false,
  };
}

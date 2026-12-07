import { useEffect, useReducer } from "react";
import { View } from "react-native";
import { formatTime } from "@/components/player/Scrubber";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { SheetAction } from "@/components/ui/SheetAction";
import type { OtherDevice } from "@/lib/player/queue-sync";

type PickUpSectionProps = {
  device: OtherDevice;
  onPickUp: () => void;
};

export function PickUpSection({ device, onPickUp }: PickUpSectionProps) {
  useMinuteTicks();
  return (
    <View>
      <SectionLabel>Pick Up From</SectionLabel>
      <SheetAction
        icon="otherDevice"
        label={device.name}
        detail={deviceDetail(device)}
        onPress={onPickUp}
      />
    </View>
  );
}

/** As in "Roads · 2:14 · 1 min ago". */
function deviceDetail(device: OtherDevice): string {
  const at = formatTime(device.positionSeconds);
  return `${device.track.title} · ${at} · ${savedAgo(device.savedAt)}`;
}

/** The phone's clock can be a little off the server's, so the future is now. */
function savedAgo(savedAt: number): string {
  const minutes = Math.floor(Math.max(0, Date.now() - savedAt) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

/** Renders again every half minute, so "1 min ago" moves on. */
function useMinuteTicks(): void {
  const [, tick] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    const timer = setInterval(tick, 30_000);
    return () => clearInterval(timer);
  }, []);
}

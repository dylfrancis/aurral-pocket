import { useState, useSyncExternalStore } from "react";
import { StyleSheet, View } from "react-native";
import { AppSheet, useSheet } from "@/components/ui/AppSheet";
import { Button } from "@/components/ui/Button";
import { NativeSlider } from "@/components/ui/NativeSlider";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import { useStopTimeLabel } from "@/hooks/player/use-sleep-timer-menu";
import { useColors } from "@/hooks/use-colors";
import { sleepAfter } from "@/lib/player/player";

const MIN_MINUTES = 5;
const MAX_MINUTES = 180;
const STEP_MINUTES = 5;
/** Past the longest time in the menu. */
const DEFAULT_MINUTES = 90;
const MINUTE_MS = 60_000;

/** "1 hr 20 min", "2 hr", "45 min". */
function formatLength(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours && `${hours} hr`, rest && `${rest} min`]
    .filter(Boolean)
    .join(" ");
}

const currentMinute = () => Math.floor(Date.now() / MINUTE_MS);

function followClock(onChange: () => void): () => void {
  const interval = setInterval(onChange, 1_000);
  return () => clearInterval(interval);
}

/** A sleep timer of any length. Mounts only while open. */
export function SleepTimerSheet({ onDismiss }: { onDismiss: () => void }) {
  const colors = useColors();
  const sheet = useSheet({ presented: true, onClosed: onDismiss });
  const [minutes, setMinutes] = useState(DEFAULT_MINUTES);
  const nowMinute = useSyncExternalStore(
    followClock,
    currentMinute,
    currentMinute,
  );
  const stopTimeLabel = useStopTimeLabel();
  const length = formatLength(minutes);

  return (
    <AppSheet sheet={sheet} background="card">
      <View style={styles.content}>
        <Text variant="title" style={styles.title}>
          Custom Timer
        </Text>
        <View style={styles.time}>
          <Text style={styles.length}>{length}</Text>
          <Text variant="caption">
            {stopTimeLabel((nowMinute + minutes) * MINUTE_MS)}
          </Text>
        </View>
        <View>
          <NativeSlider
            value={minutes}
            min={MIN_MINUTES}
            max={MAX_MINUTES}
            step={STEP_MINUTES}
            filledTrackColor={colors.brand}
            unfilledTrackColor={colors.separator}
            thumbColor={colors.brand}
            accessibilityLabel={`Time until the music stops, ${length}`}
            testID="sleep-timer-slider"
            // The platforms step in floats.
            onValueChange={(value) => setMinutes(Math.round(value))}
          />
          <View style={styles.ends}>
            <Text variant="caption">{formatLength(MIN_MINUTES)}</Text>
            <Text variant="caption">{formatLength(MAX_MINUTES)}</Text>
          </View>
        </View>
        <Button
          title="Start"
          onPress={() => {
            sleepAfter(minutes);
            sheet.close();
          }}
        />
      </View>
    </AppSheet>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 16,
    paddingTop: 8,
    gap: 20,
  },
  title: {
    fontSize: 20,
    ...Fonts.semiBold,
  },
  time: {
    alignItems: "center",
    gap: 4,
  },
  length: {
    fontSize: 34,
    lineHeight: 41,
    fontVariant: ["tabular-nums"],
    ...Fonts.semiBold,
  },
  ends: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
});

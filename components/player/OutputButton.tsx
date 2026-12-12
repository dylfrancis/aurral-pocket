import { Pressable, StyleSheet, View } from "react-native";
import { OutputIcon } from "@/components/player/OutputIcon";
import { OutputSheet } from "@/components/player/OutputSheet";
import { useSheet } from "@/components/ui/AppSheet";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import { useAudioOutput } from "@/hooks/player/use-audio-output";
import { useCastDevices } from "@/hooks/player/use-cast-devices";
import { useLivePickUp } from "@/hooks/player/use-live-pick-up";
import { useControlledDevice } from "@/lib/player/player";

type OutputButtonProps = {
  color: string;
  /**
   * For any output but the phone, as shuffle shows it's on, and for the dot
   * while another device has a queue to pick up.
   */
  activeColor: string;
};

/**
 * With Google Cast on, looks for devices before its sheet opens, since that
 * takes a few seconds.
 */
export function OutputButton({ color, activeColor }: OutputButtonProps) {
  const output = useAudioOutput();
  const network = useCastDevices();
  const pickUp = useLivePickUp();
  // Picking up plays on the phone, which the sheet offers only while it plays
  // itself.
  const otherDevice = useControlledDevice() ? null : pickUp;
  const sheet = useSheet();
  if (!output) return null;

  const tint = output.kind === "phone" ? color : activeColor;
  return (
    <View style={styles.button}>
      <Pressable
        onPress={sheet.present}
        accessibilityRole="button"
        accessibilityLabel="Audio output"
        accessibilityValue={{ text: output.name }}
        accessibilityHint={
          otherDevice
            ? `${otherDevice.name} has a queue to pick up.`
            : undefined
        }
        style={({ pressed }) => [styles.label, pressed && styles.pressed]}
      >
        <View>
          <OutputIcon color={tint} />
          {otherDevice && (
            <View
              testID="pick-up-dot"
              style={[styles.dot, { backgroundColor: activeColor }]}
            />
          )}
        </View>
        <Text
          variant="caption"
          numberOfLines={1}
          style={[styles.name, { color: tint }]}
        >
          {output.name}
        </Text>
      </Pressable>
      <OutputSheet sheet={sheet} output={output} network={network} />
    </View>
  );
}

const styles = StyleSheet.create({
  // Shrinks before the toolbar's right side does, cutting the name short.
  button: {
    flexShrink: 1,
    height: 44,
  },
  label: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  dot: {
    position: "absolute",
    top: -2,
    right: -3,
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  name: {
    ...Fonts.medium,
    flexShrink: 1,
  },
  pressed: {
    opacity: 0.6,
  },
});

import { addLevelListener } from "@/modules/shazam";
import { AppIcon } from "@/components/ui/AppIcon";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useColors } from "@/hooks/use-colors";

const SIZE = 96;

/**
 * Ring + mic icon shown while listening. The ring scale/opacity track the live
 * microphone level (via the native `onLevel` events); a gentle idle breathing
 * animation keeps it alive when it's quiet.
 */
export function ShazamListeningIndicator() {
  const colors = useColors();
  const level = useSharedValue(0);
  const idle = useSharedValue(0);

  useEffect(() => {
    idle.value = withRepeat(
      withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    );
    return () => cancelAnimation(idle);
  }, [idle]);

  useEffect(() => {
    const sub = addLevelListener((value) => {
      level.value = withTiming(value, { duration: 90 });
    });
    return () => sub?.remove();
  }, [level]);

  const ringStyle = useAnimatedStyle(() => {
    const energy = idle.value * 0.2 + level.value * 0.8;
    return {
      transform: [{ scale: 1 + energy * 0.7 }],
      opacity: 0.12 + energy * 0.4,
    };
  });

  return (
    <View style={styles.container}>
      <Animated.View
        style={[styles.ring, { backgroundColor: colors.brand }, ringStyle]}
      />
      <View style={[styles.core, { backgroundColor: colors.brand }]}>
        <AppIcon
          name="identifySong"
          size={36}
          color={colors.buttonPrimaryText}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: SIZE * 2,
    height: SIZE * 2,
    alignItems: "center",
    justifyContent: "center",
  },
  ring: {
    position: "absolute",
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
  },
  core: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
  },
});

import { useState } from "react";
import { Stack } from "expo-router";
import { useIsFocused } from "expo-router/react-navigation";
import { StatusBar } from "expo-status-bar";
import { useAnimatedReaction, type SharedValue } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { useColorScheme } from "@/hooks/use-color-scheme";

/** Once the page moves this far, iOS lays its own light blur under the header. */
const HEADER_BLURS_AT = 4;

/**
 * White status bar text over a photo's dark top edge, which a light theme's
 * dark text would be lost on. Mount it while a photo is behind the status bar.
 */
export function PhotoStatusBar({ scrollY }: { scrollY: SharedValue<number> }) {
  const isLight = useColorScheme() === "light";
  const isFocused = useIsFocused();
  const [atTop, setAtTop] = useState(true);

  useAnimatedReaction(
    () => scrollY.value < HEADER_BLURS_AT,
    (now, previous) => {
      if (now !== previous) scheduleOnRN(setAtTop, now);
    },
  );

  // A dark theme's text is already white.
  if (!isLight) return null;
  const onPhoto = atTop && isFocused;
  return (
    <>
      {/* iOS reads the style from one or the other, as the root layout says. */}
      <Stack.Screen options={{ statusBarStyle: onPhoto ? "light" : "dark" }} />
      {onPhoto ? <StatusBar style="light" animated /> : null}
    </>
  );
}

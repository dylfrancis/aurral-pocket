import { useEffect, useState } from "react";
import { Platform, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "expo-router";
import { getDefaultHeaderHeight } from "expo-router/react-navigation";
import { HAS_LIQUID_GLASS } from "@/constants/navigation";
import { useScrollHeaderHeight } from "@/hooks/use-scroll-header-height";

const GLASS_BAR_HEIGHT = 54;

// A narrower iPad window puts the tab bar at the bottom, as an iPhone does.
const TOP_TAB_BAR_MIN_WIDTH = 700;

/**
 * How far an artist's photo reaches up under the header. While the page slides
 * in, the header's height is first the navigator's guess and then the last
 * screen's large title, and the photo would move with each. So the bars are
 * added up here, and the measured height only counts once the page has opened.
 */
export function useHeroBleed() {
  const navigation = useNavigation();
  const { top } = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const headerHeight = useScrollHeaderHeight();
  // The navigator starts at this guess and holds it until iOS reports the
  // header. A page that shows at once, as Now Playing's artist link does when
  // it switches tabs, opens before that report.
  const [guess] = useState(() =>
    getDefaultHeaderHeight({ width, height }, false, top),
  );
  const [opened, setOpened] = useState(false);
  // Kept with its window's width, as a resized window can move the tab bar.
  const [measured, setMeasured] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const unsubscribeStart = navigation.addListener(
      "transitionStart" as never,
      () => setOpened(false),
    );
    const unsubscribeEnd = navigation.addListener(
      "transitionEnd" as never,
      (event: { data?: { closing?: boolean } }) => {
        if (!event.data?.closing) setOpened(true);
      },
    );
    return () => {
      unsubscribeStart();
      unsubscribeEnd();
    };
  }, [navigation]);

  if (opened && headerHeight !== guess) {
    setOpened(false);
    setMeasured({ width, height: headerHeight });
  }

  if (!HAS_LIQUID_GLASS) return 0;
  if (measured.width === width) return measured.height;
  const hasTopTabBar =
    Platform.OS === "ios" && Platform.isPad && width >= TOP_TAB_BAR_MIN_WIDTH;
  return top + GLASS_BAR_HEIGHT * (hasTopTabBar ? 2 : 1);
}

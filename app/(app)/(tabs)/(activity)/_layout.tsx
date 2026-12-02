import { Stack } from "expo-router";
import { MiniPlayerHost } from "@/components/player/MiniPlayerHost";
import { artistScreens } from "@/components/navigation/tab-screens";
import { stackScreenOptions } from "@/constants/navigation";
import { useColors } from "@/hooks/use-colors";
import { useSidePadding } from "@/hooks/use-side-insets";

// Queue is the tab's landing route.
export const unstable_settings = {
  anchor: "queue",
};

export default function ActivityLayout() {
  const colors = useColors();
  const sidePadding = useSidePadding();

  // The three views are siblings in *this* Stack rather than screens of a
  // nested navigator. iOS only collapses a large title when it can reach the
  // scroll view by following the first child at each level, and any nested
  // navigator (a pager, a tab bar) inserts a view that breaks that chain.
  // Keeping them flat is what lets Activity behave like Library and Discover.
  const feedOptions = {
    title: "Activity",
    headerLargeTitleEnabled: true,
    // Switching views is a filter, not a journey — no push animation.
    animation: "none" as const,
  };

  return (
    <MiniPlayerHost>
      <Stack screenOptions={stackScreenOptions(colors, sidePadding)}>
        <Stack.Screen name="queue" options={feedOptions} />
        <Stack.Screen name="review" options={feedOptions} />
        <Stack.Screen name="history" options={feedOptions} />
        {artistScreens(colors)}
      </Stack>
    </MiniPlayerHost>
  );
}

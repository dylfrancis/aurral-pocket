import { Stack } from "expo-router";
import { MiniPlayerHost } from "@/components/player/MiniPlayerHost";
import { artistScreens } from "@/components/navigation/tab-screens";
import {
  SEARCH_PLACEHOLDERS,
  layoutSearchBar,
  stackScreenOptions,
} from "@/constants/navigation";
import { useColors } from "@/hooks/use-colors";
import { useSidePadding } from "@/hooks/use-side-insets";

export default function RecentlyPlayedLayout() {
  const colors = useColors();
  const sidePadding = useSidePadding();

  return (
    <MiniPlayerHost>
      <Stack screenOptions={stackScreenOptions(colors, sidePadding)}>
        <Stack.Screen
          name="index"
          options={{
            title: "Recently Played",
            headerLargeTitleEnabled: true,
            ...layoutSearchBar(SEARCH_PLACEHOLDERS.albums, colors),
          }}
        />
        {artistScreens(colors)}
      </Stack>
    </MiniPlayerHost>
  );
}

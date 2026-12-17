import { Stack } from "expo-router";
import { MiniPlayerHost } from "@/components/player/MiniPlayerHost";
import { TabStack } from "@/components/navigation/TabStack";
import { artistScreens } from "@/components/navigation/tab-screens";
import { SEARCH_PLACEHOLDERS, layoutSearchBar } from "@/constants/navigation";
import { useHeaderColors } from "@/hooks/use-colors";

// A link that opens one of this tab's pages keeps the tab's home beneath it.
export const unstable_settings = {
  anchor: "index",
};

export default function RecentlyPlayedLayout() {
  const colors = useHeaderColors();

  return (
    <MiniPlayerHost>
      <TabStack>
        <Stack.Screen
          name="index"
          options={{
            title: "Recently Played",
            headerLargeTitleEnabled: true,
            ...layoutSearchBar(SEARCH_PLACEHOLDERS.albums, colors),
          }}
        />
        {artistScreens(colors)}
      </TabStack>
    </MiniPlayerHost>
  );
}

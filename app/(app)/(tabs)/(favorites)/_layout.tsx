import { Stack } from "expo-router";
import { MiniPlayerHost } from "@/components/player/MiniPlayerHost";
import { TabStack } from "@/components/navigation/TabStack";
import { artistScreens } from "@/components/navigation/tab-screens";
import { SEARCH_PLACEHOLDERS, layoutSearchBar } from "@/constants/navigation";
import { useColors } from "@/hooks/use-colors";

export default function FavoritesLayout() {
  const colors = useColors();

  return (
    <MiniPlayerHost>
      <TabStack>
        <Stack.Screen
          name="index"
          options={{
            title: "Favorites",
            headerLargeTitleEnabled: true,
            ...layoutSearchBar(SEARCH_PLACEHOLDERS.favorites, colors),
          }}
        />
        {artistScreens(colors)}
      </TabStack>
    </MiniPlayerHost>
  );
}

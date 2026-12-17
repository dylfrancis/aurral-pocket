import { Stack } from "expo-router";
import { MiniPlayerHost } from "@/components/player/MiniPlayerHost";
import { TabStack } from "@/components/navigation/TabStack";
import {
  artistScreens,
  favoritesScreens,
} from "@/components/navigation/tab-screens";
import { SEARCH_PLACEHOLDERS, layoutSearchBar } from "@/constants/navigation";
import { useHeaderColors } from "@/hooks/use-colors";

// A link that opens one of this tab's pages keeps the tab's home beneath it.
export const unstable_settings = {
  anchor: "index",
};

export default function FavoritesLayout() {
  const colors = useHeaderColors();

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
        {favoritesScreens(colors)}
        {artistScreens(colors)}
      </TabStack>
    </MiniPlayerHost>
  );
}

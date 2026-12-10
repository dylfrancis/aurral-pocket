import { Stack } from "expo-router";
import { MiniPlayerHost } from "@/components/player/MiniPlayerHost";
import { TabStack } from "@/components/navigation/TabStack";
import {
  artistScreens,
  editorialPlaylistScreen,
  flowScreens,
  playlistScreens,
  shazamHistoryScreen,
} from "@/components/navigation/tab-screens";
import { SEARCH_PLACEHOLDERS, layoutSearchBar } from "@/constants/navigation";
import { useColors } from "@/hooks/use-colors";

export default function SearchLayout() {
  const colors = useColors();

  return (
    <MiniPlayerHost>
      <TabStack>
        <Stack.Screen
          name="index"
          options={{
            title: "Search",
            headerLargeTitleEnabled: true,
            ...layoutSearchBar(SEARCH_PLACEHOLDERS.search, colors),
          }}
        />
        <Stack.Screen
          name="results"
          options={({ route }) => ({
            title: (route.params as { q?: string })?.q ?? "Results",
            headerBackButtonDisplayMode: "minimal",
          })}
        />
        {artistScreens(colors)}
        {flowScreens(colors)}
        {playlistScreens(colors)}
        {editorialPlaylistScreen()}
        {shazamHistoryScreen()}
      </TabStack>
    </MiniPlayerHost>
  );
}

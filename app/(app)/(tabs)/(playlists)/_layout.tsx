import { Stack } from "expo-router";
import { MiniPlayerHost } from "@/components/player/MiniPlayerHost";
import { TabStack } from "@/components/navigation/TabStack";
import {
  artistScreens,
  flowScreens,
  playlistScreens,
} from "@/components/navigation/tab-screens";
import { useColors } from "@/hooks/use-colors";

export default function PlaylistsLayout() {
  const colors = useColors();

  return (
    <MiniPlayerHost>
      <TabStack>
        <Stack.Screen
          name="index"
          options={{ title: "Playlists", headerLargeTitleEnabled: true }}
        />
        {playlistScreens(colors)}
        {flowScreens(colors)}
        {artistScreens(colors)}
      </TabStack>
    </MiniPlayerHost>
  );
}

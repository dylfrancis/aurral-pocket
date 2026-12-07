import { Stack } from "expo-router";
import { MiniPlayerHost } from "@/components/player/MiniPlayerHost";
import { TabStack } from "@/components/navigation/TabStack";
import {
  artistScreens,
  playlistScreens,
} from "@/components/navigation/tab-screens";
import { useColors } from "@/hooks/use-colors";

export default function OfflineLayout() {
  const colors = useColors();

  return (
    <MiniPlayerHost>
      <TabStack>
        <Stack.Screen
          name="index"
          options={{ title: "Offline", headerLargeTitleEnabled: true }}
        />
        {playlistScreens(colors)}
        {artistScreens(colors)}
      </TabStack>
    </MiniPlayerHost>
  );
}

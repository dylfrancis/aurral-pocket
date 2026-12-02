import { Stack } from "expo-router";
import { MiniPlayerHost } from "@/components/player/MiniPlayerHost";
import {
  artistScreens,
  playlistScreens,
} from "@/components/navigation/tab-screens";
import { stackScreenOptions } from "@/constants/navigation";
import { useColors } from "@/hooks/use-colors";
import { useSidePadding } from "@/hooks/use-side-insets";

export default function OfflineLayout() {
  const colors = useColors();
  const sidePadding = useSidePadding();

  return (
    <MiniPlayerHost>
      <Stack screenOptions={stackScreenOptions(colors, sidePadding)}>
        <Stack.Screen
          name="index"
          options={{ title: "Offline", headerLargeTitleEnabled: true }}
        />
        {playlistScreens(colors)}
        {artistScreens(colors)}
      </Stack>
    </MiniPlayerHost>
  );
}

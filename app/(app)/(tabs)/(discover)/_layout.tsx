import { Stack } from "expo-router";
import { MiniPlayerHost } from "@/components/player/MiniPlayerHost";
import { TabStack } from "@/components/navigation/TabStack";
import {
  artistScreens,
  discoverScreens,
} from "@/components/navigation/tab-screens";
import { useColors } from "@/hooks/use-colors";

export default function DiscoverLayout() {
  const colors = useColors();

  return (
    <MiniPlayerHost>
      <TabStack>
        <Stack.Screen
          name="index"
          options={{
            title: "Discover",
            headerLargeTitleEnabled: true,
          }}
        />
        {artistScreens(colors)}
        {discoverScreens(colors)}
      </TabStack>
    </MiniPlayerHost>
  );
}

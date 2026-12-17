import { Stack } from "expo-router";
import { MiniPlayerHost } from "@/components/player/MiniPlayerHost";
import { TabStack } from "@/components/navigation/TabStack";
import {
  artistScreens,
  discoverScreens,
} from "@/components/navigation/tab-screens";
import { useHeaderColors } from "@/hooks/use-colors";

// A link that opens one of this tab's pages keeps the tab's home beneath it.
export const unstable_settings = {
  anchor: "index",
};

export default function DiscoverLayout() {
  const colors = useHeaderColors();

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

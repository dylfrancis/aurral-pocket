import { Stack } from "expo-router";
import { MiniPlayerHost } from "@/components/player/MiniPlayerHost";
import { TabStack } from "@/components/navigation/TabStack";
import {
  artistScreens,
  flowScreens,
} from "@/components/navigation/tab-screens";
import { useColors } from "@/hooks/use-colors";

export default function FlowLayout() {
  const colors = useColors();

  return (
    <MiniPlayerHost>
      <TabStack>
        <Stack.Screen
          name="index"
          options={{
            title: "Flows",
            headerLargeTitleEnabled: true,
          }}
        />
        {flowScreens(colors)}
        {/* A track's Go to Album and Go to Artist open inside the tab. */}
        {artistScreens(colors)}
      </TabStack>
    </MiniPlayerHost>
  );
}

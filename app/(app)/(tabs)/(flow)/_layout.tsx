import { Stack } from "expo-router";
import { MiniPlayerHost } from "@/components/player/MiniPlayerHost";
import {
  artistScreens,
  flowScreens,
} from "@/components/navigation/tab-screens";
import { stackScreenOptions } from "@/constants/navigation";
import { useColors } from "@/hooks/use-colors";
import { useSidePadding } from "@/hooks/use-side-insets";

export default function FlowLayout() {
  const colors = useColors();
  const sidePadding = useSidePadding();

  return (
    <MiniPlayerHost>
      <Stack screenOptions={stackScreenOptions(colors, sidePadding)}>
        <Stack.Screen
          name="index"
          options={{
            title: "Flows",
            headerLargeTitleEnabled: true,
          }}
        />
        {flowScreens()}
        {/* A track's Go to Album and Go to Artist open inside the tab. */}
        {artistScreens(colors)}
      </Stack>
    </MiniPlayerHost>
  );
}

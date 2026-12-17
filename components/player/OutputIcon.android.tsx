import MediaOutputIcon from "@expo/material-symbols/media_output.xml";
import { Icon } from "@expo/ui/jetpack-compose";
import type { OutputIconProps } from "@/components/player/OutputIcon";
import { ThemedHost } from "@/components/ui/ThemedHost";

/** The system output switcher's glyph. */
export function OutputIcon({ color }: OutputIconProps) {
  return (
    <ThemedHost matchContents>
      <Icon source={MediaOutputIcon} tint={color} size={28} />
    </ThemedHost>
  );
}

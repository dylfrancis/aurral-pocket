import { IconButton } from "@/components/ui/IconButton";
import { useColors } from "@/hooks/use-colors";

export function TrackMenuButton({
  trackName,
  onPress,
}: {
  trackName: string;
  onPress: () => void;
}) {
  const colors = useColors();

  return (
    <IconButton
      icon="more"
      size={18}
      color={colors.subtle}
      accessibilityLabel={`More actions for ${trackName}`}
      onPress={onPress}
      style={{ marginLeft: 4 }}
    />
  );
}

import { View } from "react-native";
import { Skeleton } from "@/components/ui/Skeleton";
import { PLAY_ROW_HEIGHT, wideRowStyles } from "@/components/ui/PlayRow";

const RADIUS = PLAY_ROW_HEIGHT / 2;

/**
 * A wide PlayRow's place. Its own file, so a screen that draws a PlayRow
 * doesn't load the skeleton's animation.
 */
export function PlayRowSkeleton() {
  return (
    <View style={wideRowStyles.row}>
      <View style={wideRowStyles.fill}>
        <Skeleton width="100%" height={PLAY_ROW_HEIGHT} borderRadius={RADIUS} />
      </View>
      <View style={wideRowStyles.fill}>
        <Skeleton width="100%" height={PLAY_ROW_HEIGHT} borderRadius={RADIUS} />
      </View>
      <Skeleton
        width={PLAY_ROW_HEIGHT}
        height={PLAY_ROW_HEIGHT}
        borderRadius={RADIUS}
      />
    </View>
  );
}

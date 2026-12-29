import { useCallback, useState } from "react";
import {
  Linking,
  Pressable,
  StyleSheet,
  type TextLayoutEvent,
  View,
} from "react-native";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { SectionLabel } from "@/components/ui/SectionLabel";
import { useColors } from "@/hooks/use-colors";

type ArtistBioSectionProps = {
  bio: string | null | undefined;
  artistName: string;
  mbid: string;
};

export function ArtistBioSection({
  bio,
  artistName,
  mbid,
}: ArtistBioSectionProps) {
  const colors = useColors();
  const [expanded, setExpanded] = useState(false);
  const [truncated, setTruncated] = useState(false);

  const onTextLayout = useCallback((e: TextLayoutEvent) => {
    setTruncated(e.nativeEvent.lines.length >= 4);
  }, []);

  return (
    <>
      {bio && (
        <View style={styles.bioSection}>
          <SectionLabel>About</SectionLabel>
          <Text
            variant="caption"
            style={styles.bio}
            numberOfLines={expanded ? undefined : 4}
            onTextLayout={onTextLayout}
          >
            {bio}
          </Text>
          {(truncated || expanded) && (
            <Pressable onPress={() => setExpanded((prev) => !prev)}>
              <Text variant="caption" style={{ color: colors.brand }}>
                {expanded ? "Show less" : "Show more"}
              </Text>
            </Pressable>
          )}
        </View>
      )}

      <View style={styles.links}>
        <Button
          title="Last.fm"
          icon="openExternal"
          variant="secondary"
          size="small"
          accessibilityRole="link"
          onPress={() =>
            Linking.openURL(
              `https://www.last.fm/music/${encodeURIComponent(artistName)}`,
            )
          }
        />
        <Button
          title="MusicBrainz"
          icon="openExternal"
          variant="secondary"
          size="small"
          accessibilityRole="link"
          onPress={() =>
            Linking.openURL(`https://musicbrainz.org/artist/${mbid}`)
          }
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  bioSection: {
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 6,
  },
  bio: {
    lineHeight: 18,
  },
  links: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 16,
  },
});

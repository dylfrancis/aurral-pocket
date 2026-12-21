import React from "react";
import { StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import { CollectionArtwork } from "@/components/flow/CollectionArtwork";
import { CoverArtImage } from "@/components/library/CoverArtImage";
import { SaveStatusChip } from "@/components/offline/SaveStatusChip";
import { SavedSongArtwork } from "@/components/offline/SavedSongArtwork";
import { AppIcon } from "@/components/ui/AppIcon";
import { Card } from "@/components/ui/Card";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import {
  unfinishedSaveNames,
  type UnfinishedSave,
} from "@/hooks/offline/use-unfinished-saves";
import { useColors } from "@/hooks/use-colors";

const ART_SIZE = 56;

export function UnfinishedSaveArtwork({ save }: { save: UnfinishedSave }) {
  const colors = useColors();
  if (!("item" in save)) {
    return (
      <View style={[styles.tile, { backgroundColor: colors.tagFill }]}>
        <AppIcon name="favorited" size={22} color={colors.subtle} />
      </View>
    );
  }
  const { item } = save;
  switch (item.kind) {
    case "album":
      return (
        <CoverArtImage
          type="album"
          mbid={item.route.albumMbid}
          coverUrl={item.route.coverUrl || undefined}
          size={ART_SIZE}
          borderRadius={6}
        />
      );
    case "playlist":
      return (
        <CollectionArtwork
          collection={item.playlist}
          kind="playlist"
          size={ART_SIZE}
          radius={6}
        />
      );
    case "song":
      return <SavedSongArtwork track={item.track} />;
  }
}

/** Drawn like the server's rows beside it in Activity. */
export const UnfinishedSaveRow = React.memo(function UnfinishedSaveRow({
  save,
  onPress,
  onLongPress,
}: {
  save: UnfinishedSave;
  /** Opens its page. A song has none. */
  onPress?: () => void;
  onLongPress: () => void;
}) {
  const colors = useColors();
  const { title, subtitle } = unfinishedSaveNames(save);
  return (
    <Card
      style={styles.row}
      onPress={onPress}
      onLongPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
        onLongPress();
      }}
      delayLongPress={300}
    >
      <UnfinishedSaveArtwork save={save} />
      <View style={styles.meta}>
        <Text variant="body" numberOfLines={1} style={styles.title}>
          {title}
        </Text>
        {subtitle ? (
          <Text
            variant="caption"
            numberOfLines={1}
            style={{ color: colors.subtle }}
          >
            {subtitle}
          </Text>
        ) : null}
        <View style={styles.status}>
          <SaveStatusChip status={save} />
        </View>
      </View>
    </Card>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 10,
  },
  tile: {
    width: ART_SIZE,
    height: ART_SIZE,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  meta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    ...Fonts.semiBold,
  },
  status: {
    flexDirection: "row",
    paddingTop: 2,
  },
});

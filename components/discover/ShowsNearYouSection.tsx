import { useCallback, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import { useNearbyShows } from "@/hooks/discover";
import { useColors } from "@/hooks/use-colors";
import { nearbyCityLabel } from "@/lib/discover/nearby-shows";
import type { ConcertEvent } from "@/lib/types/search";
import { NearbyLocationMenu } from "./NearbyLocationMenu";
import {
  ENTER_LOCATION_LABEL,
  YOUR_LOCATION_LABEL,
} from "./nearby-location-menu-types";
import { NearbyZipEditorSheet } from "./NearbyZipEditorSheet";
import { ShowFeedTile, WIDE_TILE_WIDTH } from "./ShowFeedTile";
import { ViewAllCard } from "./ViewAllCard";

type Props = {
  onShowPress: (show: ConcertEvent) => void;
  onViewAll: () => void;
};

// The web's rail size on a phone.
const TILE_LIMIT = 12;
const TILE_HEIGHT = (WIDE_TILE_WIDTH * 9) / 16;

/** Wide show tiles, as the web's For You draws them. */
export function ShowsNearYouSection({ onShowPress, onViewAll }: Props) {
  const colors = useColors();
  const {
    data,
    location,
    isLoading,
    errorMessage,
    mode,
    appliedZip,
    appliedCountry,
    saving,
    chooseYourLocation,
    saveZip,
    locationLabel,
  } = useNearbyShows();
  const [zipEditorVisible, setZipEditorVisible] = useState(false);

  const handleShowPress = useCallback(
    (show: ConcertEvent) => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      onShowPress(show);
    },
    [onShowPress],
  );

  const status = (title: string, message?: string | null) => (
    <Card bordered style={styles.statusCard}>
      <Text variant="body" style={[styles.statusTitle, { color: colors.text }]}>
        {title}
      </Text>
      {message ? (
        <Text
          variant="caption"
          style={[styles.statusBody, { color: colors.subtle }]}
        >
          {message}
        </Text>
      ) : null}
    </Card>
  );

  const shows = data?.shows ?? [];
  let content;
  if (isLoading) {
    content = (
      <View style={styles.tiles} testID="shows-near-you-skeleton">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton
            key={i}
            width={WIDE_TILE_WIDTH}
            height={TILE_HEIGHT}
            borderRadius={10}
          />
        ))}
      </View>
    );
  } else if (errorMessage) {
    content = status("Could not load nearby shows.", errorMessage);
  } else if (!location) {
    content = (
      <Card bordered style={styles.statusCard}>
        <Text
          variant="caption"
          style={[styles.statusBody, { color: colors.subtle }]}
        >
          Find concerts by artists you listen to.
        </Text>
        <View style={styles.choices}>
          <Button
            title={YOUR_LOCATION_LABEL}
            loading={saving}
            disabled={saving}
            onPress={chooseYourLocation}
          />
          <Button
            variant="inline"
            title={ENTER_LOCATION_LABEL}
            disabled={saving}
            onPress={() => setZipEditorVisible(true)}
          />
        </View>
      </Card>
    );
  } else if (location.resolved === false) {
    content = status("ZIP or postal code not found.");
  } else if (shows.length === 0) {
    content = status(`No matching shows near ${locationLabel}.`);
  } else {
    content = (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tiles}
      >
        {shows.slice(0, TILE_LIMIT).map((show) => (
          <ShowFeedTile
            key={show.id}
            show={show}
            feedStyle="wide"
            onPress={handleShowPress}
          />
        ))}
        {shows.length > TILE_LIMIT ? (
          <ViewAllCard size={TILE_HEIGHT} onPress={onViewAll} />
        ) : null}
      </ScrollView>
    );
  }

  return (
    <View style={styles.container}>
      <SectionHeader
        title="Shows Near You"
        onNavigate={onViewAll}
        trailing={
          location ? (
            <NearbyLocationMenu
              cityLabel={nearbyCityLabel(location)}
              mode={mode}
              appliedZip={appliedZip}
              appliedCountry={appliedCountry}
              onSelectYourLocation={chooseYourLocation}
              onEnterLocation={() => setZipEditorVisible(true)}
              triggerColor={colors.text}
            />
          ) : null
        }
      />
      {content}
      <NearbyZipEditorSheet
        visible={zipEditorVisible}
        currentZip={appliedZip}
        currentCountry={appliedCountry}
        onSave={saveZip}
        onClose={() => setZipEditorVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingTop: 12,
  },
  tiles: {
    flexDirection: "row",
    paddingHorizontal: 16,
    gap: 12,
  },
  statusCard: {
    marginHorizontal: 16,
    marginTop: 8,
    padding: 16,
    gap: 6,
  },
  statusTitle: {
    ...Fonts.semiBold,
    fontSize: 15,
  },
  statusBody: {
    fontSize: 13,
    lineHeight: 18,
  },
  choices: {
    paddingTop: 8,
    gap: 4,
  },
});

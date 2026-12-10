import { useCallback, useMemo, useState } from "react";
import { Alert, SectionList, StyleSheet, View } from "react-native";
import { Stack } from "expo-router";
import { EmptyState } from "@/components/library/EmptyState";
import { useSheet } from "@/components/ui/AppSheet";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { nativeIcon } from "@/constants/icons";
import { useColors } from "@/hooks/use-colors";
import { useDateTimeFormat } from "@/hooks/use-date-time-format";
import {
  clearShazamHistory,
  useShazamHistory,
  type ShazamHistoryEntry,
} from "@/lib/shazam/history";
import {
  groupHistoryByDay,
  identifiedTime,
} from "@/lib/shazam/history-sections";
import { ShazamHistoryRow } from "./ShazamHistoryRow";
import type { ReleaseRoute } from "./ShazamMatchResult";
import { ShazamMatchSheet } from "./ShazamMatchSheet";

type Props = {
  onViewArtist: (mbid: string, name: string) => void;
  onViewRelease: (params: ReleaseRoute) => void;
  onSearchManually: (query: string) => void;
};

/** The songs Shazam identified for this account, newest first. */
export function ShazamHistoryScreen(props: Props) {
  const colors = useColors();
  // Repaint the times when the server format changes.
  useDateTimeFormat();
  const { entries, isLoaded } = useShazamHistory();
  const sections = useMemo(() => groupHistoryByDay(entries), [entries]);

  const sheet = useSheet();
  const [openedEntry, setOpenedEntry] = useState<ShazamHistoryEntry | null>(
    null,
  );
  const { present } = sheet;
  const open = useCallback(
    (entry: ShazamHistoryEntry) => {
      setOpenedEntry(entry);
      present();
    },
    [present],
  );

  const confirmClear = useCallback(
    () =>
      Alert.alert(
        "Clear Shazam History?",
        "This removes every song you’ve identified on this account.",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Clear",
            style: "destructive",
            onPress: () => void clearShazamHistory(),
          },
        ],
      ),
    [],
  );

  return (
    <>
      <Stack.Toolbar placement="right">
        {entries.length > 0 ? (
          <Stack.Toolbar.Menu
            icon={nativeIcon("more")}
            accessibilityLabel="Shazam History actions"
          >
            <Stack.Toolbar.MenuAction
              icon={nativeIcon("delete")}
              destructive
              onPress={confirmClear}
            >
              Clear History…
            </Stack.Toolbar.MenuAction>
          </Stack.Toolbar.Menu>
        ) : null}
      </Stack.Toolbar>
      <SectionList
        sections={sections}
        keyExtractor={(entry) => `${entry.identifiedAt}:${entry.match.title}`}
        renderItem={({ item }) => (
          <ShazamHistoryRow
            entry={item}
            whenIdentified={identifiedTime(item.identifiedAt)}
            onPress={() => open(item)}
          />
        )}
        renderSectionHeader={({ section }) => (
          <View style={styles.dayHeader}>
            <SectionHeader title={section.title} />
          </View>
        )}
        stickySectionHeadersEnabled={false}
        ListEmptyComponent={
          isLoaded ? (
            <EmptyState
              icon="identifySong"
              message="Songs you identify with Shazam show up here"
            />
          ) : undefined
        }
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        style={{ backgroundColor: colors.background }}
      />
      <ShazamMatchSheet
        sheet={sheet}
        match={openedEntry?.match ?? null}
        {...props}
      />
    </>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingBottom: 32,
  },
  dayHeader: {
    paddingTop: 16,
  },
});

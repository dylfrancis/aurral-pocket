import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Linking,
  Pressable,
  StyleSheet,
  View,
  type ScrollViewInstance,
} from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import {
  AppSheet,
  AppSheetScrollView,
  type Sheet,
} from "@/components/ui/AppSheet";
import { SheetMessage } from "@/components/ui/SheetMessage";
import { Text } from "@/components/ui/Text";
import { useShazam } from "@/hooks/shazam/use-shazam";
import { useDateTimeFormat } from "@/hooks/use-date-time-format";
import {
  sameSong,
  useShazamHistory,
  type ShazamHistoryEntry,
} from "@/lib/shazam/history";
import { identifiedWhen } from "@/lib/shazam/history-sections";
import { Fonts } from "@/constants/theme";
import { ShazamHistoryRow } from "./ShazamHistoryRow";
import { ShazamListeningIndicator } from "./ShazamListeningIndicator";
import { ShazamMatchResult, type ReleaseRoute } from "./ShazamMatchResult";
import { useColors } from "@/hooks/use-colors";

/** How many of the history's newest songs list under whatever the sheet shows. */
const RECENT_LIMIT = 5;

type Props = {
  sheet: Sheet;
  /** Navigate to an artist within the host tab's stack. */
  onViewArtist: (mbid: string, name: string) => void;
  /** Navigate to a release page within the host tab's stack. */
  onViewRelease: (params: ReleaseRoute) => void;
  /** Open the search tab prefilled with a query. */
  onSearchManually: (query: string) => void;
};

// Fits its content and scrolls past most of the screen: a sheet with snap
// points doesn't scroll its content.
export function ShazamSheet({ sheet, ...props }: Props) {
  return (
    <AppSheet sheet={sheet}>
      <ShazamSession sheet={sheet} {...props} />
    </AppSheet>
  );
}

/** Mounts only while the sheet is up, so it listens from each opening. */
function ShazamSession({
  sheet,
  onViewArtist,
  onViewRelease,
  onSearchManually,
}: Props) {
  const colors = useColors();
  const router = useRouter();
  const shazam = useShazam();
  const { status, start, cancel, reset } = shazam;
  const { close, isPresented } = sheet;
  // Repaint the times when the server format changes.
  useDateTimeFormat();
  const history = useShazamHistory().entries;
  const scrollRef = useRef<ScrollViewInstance>(null);

  const [openedRecent, setOpenedRecent] = useState<ShazamHistoryEntry | null>(
    null,
  );
  const shownMatch =
    openedRecent?.match ?? (status === "matched" ? shazam.match : null);
  const recent = useMemo(
    () =>
      history
        .filter((entry) => !shownMatch || !sameSong(entry.match, shownMatch))
        .slice(0, RECENT_LIMIT),
    [history, shownMatch],
  );

  // The mic stops: the sheet shows a song it already knows.
  const openRecent = useCallback(
    (entry: ShazamHistoryEntry) => {
      cancel();
      setOpenedRecent(entry);
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    },
    [cancel],
  );

  useEffect(() => {
    start();
  }, [start]);

  // The mic stops as the sheet starts to close, not once it has gone.
  useEffect(() => {
    if (!isPresented) cancel();
  }, [isPresented, cancel]);

  const dismiss = useCallback(() => close(), [close]);

  const handleRetry = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    reset();
    start();
  }, [reset, start]);

  // Each leaves the tab's page, so it waits for the sheet to go.
  const handleViewArtist = useCallback(
    (mbid: string, name: string) => close(() => onViewArtist(mbid, name)),
    [close, onViewArtist],
  );

  const handleViewRelease = useCallback(
    (params: ReleaseRoute) => close(() => onViewRelease(params)),
    [close, onViewRelease],
  );

  const handleSearchManually = useCallback(
    (query: string) => close(() => onSearchManually(query)),
    [close, onSearchManually],
  );

  // Every tab with the Shazam button has the page.
  const handleOpenHistory = useCallback(
    () => close(() => router.push("/shazam-history")),
    [close, router],
  );

  return (
    <AppSheetScrollView ref={scrollRef} contentContainerStyle={styles.content}>
      {openedRecent ? (
        <ShazamMatchResult
          key={`${openedRecent.identifiedAt}:${openedRecent.match.title}`}
          match={openedRecent.match}
          onViewArtist={handleViewArtist}
          onViewRelease={handleViewRelease}
          onSearchManually={handleSearchManually}
        />
      ) : status === "matched" && shazam.match ? (
        <ShazamMatchResult
          match={shazam.match}
          onViewArtist={handleViewArtist}
          onViewRelease={handleViewRelease}
          onSearchManually={handleSearchManually}
        />
      ) : status === "permission_denied" ? (
        <SheetMessage
          icon="micOff"
          title="Microphone access needed"
          body="Aurral needs the microphone to identify the song playing around you."
          primary={{
            label: "Open Settings",
            onPress: () => Linking.openSettings(),
          }}
          secondary={{ label: "Not now", onPress: dismiss }}
        />
      ) : status === "no_match" ? (
        <SheetMessage
          icon="help"
          title="Couldn't recognize the song"
          body="Move closer to the source, lower background noise, and try again."
          primary={{ label: "Try again", onPress: handleRetry }}
          secondary={{ label: "Done", onPress: dismiss }}
        />
      ) : status === "error" ? (
        <SheetMessage
          icon="warning"
          title="Something went wrong"
          body={shazam.errorMessage ?? "Please try again."}
          primary={{ label: "Try again", onPress: handleRetry }}
          secondary={{ label: "Done", onPress: dismiss }}
        />
      ) : (
        <SheetMessage
          art={<ShazamListeningIndicator />}
          title="Listening…"
          body="Point your phone toward the music"
          secondary={{ label: "Cancel", onPress: dismiss }}
        />
      )}
      {history.length > 0 && (
        <View style={styles.recent}>
          {recent.length > 0 && (
            <Text
              variant="caption"
              style={[styles.recentLabel, { color: colors.subtle }]}
            >
              Recent
            </Text>
          )}
          {recent.map((entry) => (
            <ShazamHistoryRow
              key={`${entry.identifiedAt}:${entry.match.title}`}
              entry={entry}
              whenIdentified={identifiedWhen(entry.identifiedAt)}
              onPress={() => openRecent(entry)}
            />
          ))}
          <HistoryLink
            onPress={handleOpenHistory}
            isFirst={recent.length === 0}
          />
        </View>
      )}
    </AppSheetScrollView>
  );
}

/** Every row above it draws its own bottom line. */
function HistoryLink({
  onPress,
  isFirst,
}: {
  onPress: () => void;
  isFirst: boolean;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.historyLink,
        isFirst && styles.historyLinkFirst,
        { borderColor: colors.separator, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <AppIcon name="shazamHistory" size={20} color={colors.brand} />
      <Text variant="body" style={styles.historyLabel}>
        Shazam History
      </Text>
      <AppIcon name="chevronForward" size={16} color={colors.subtle} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingTop: 8,
    paddingBottom: 24,
  },
  recent: {
    marginTop: 24,
  },
  recentLabel: {
    ...Fonts.semiBold,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    fontSize: 12,
    paddingHorizontal: 16,
    paddingBottom: 4,
  },
  historyLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  historyLinkFirst: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  historyLabel: {
    flex: 1,
    ...Fonts.medium,
  },
});

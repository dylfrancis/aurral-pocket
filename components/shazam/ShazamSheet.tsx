import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Linking,
  Pressable,
  StyleSheet,
  View,
  type ScrollViewInstance,
} from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import type { IconKey } from "@/constants/icons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import {
  AppSheet,
  AppSheetScrollView,
  type Sheet,
} from "@/components/ui/AppSheet";
import { Text } from "@/components/ui/Text";
import { IS_IOS } from "@/constants/platform";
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

export function ShazamSheet({ sheet, ...props }: Props) {
  const [expanded, setExpanded] = useState(false);

  return (
    <AppSheet
      sheet={sheet}
      // A result that needs room grows the sheet. Android keeps the height a
      // sheet opened at, so there it stays draggable instead.
      snapPoints={IS_IOS && expanded ? ["full"] : ["half", "full"]}
    >
      <ShazamSession sheet={sheet} onExpand={setExpanded} {...props} />
    </AppSheet>
  );
}

/** Mounts only while the sheet is up, so it listens from each opening. */
function ShazamSession({
  sheet,
  onExpand,
  onViewArtist,
  onViewRelease,
  onSearchManually,
}: Props & { onExpand: (expanded: boolean) => void }) {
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

  // The next opening starts compact.
  useEffect(() => () => onExpand(false), [onExpand]);

  // Listening again, as after a retry, needs no room.
  useEffect(() => {
    if (status === "listening") onExpand(false);
  }, [status, onExpand]);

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
          onResolved={onExpand}
        />
      ) : status === "matched" && shazam.match ? (
        <ShazamMatchResult
          match={shazam.match}
          onViewArtist={handleViewArtist}
          onViewRelease={handleViewRelease}
          onSearchManually={handleSearchManually}
          onResolved={onExpand}
        />
      ) : status === "permission_denied" ? (
        <CenteredState
          icon="micOff"
          title="Microphone access needed"
          body="Aurral needs the microphone to identify the song playing around you."
          primaryLabel="Open Settings"
          onPrimary={() => Linking.openSettings()}
          secondaryLabel="Not now"
          onSecondary={dismiss}
        />
      ) : status === "no_match" ? (
        <CenteredState
          icon="help"
          title="Couldn't recognize the song"
          body="Move closer to the source, lower background noise, and try again."
          primaryLabel="Try again"
          onPrimary={handleRetry}
          secondaryLabel="Done"
          onSecondary={dismiss}
        />
      ) : status === "error" ? (
        <CenteredState
          icon="warning"
          title="Something went wrong"
          body={shazam.errorMessage ?? "Please try again."}
          primaryLabel="Try again"
          onPrimary={handleRetry}
          secondaryLabel="Done"
          onSecondary={dismiss}
        />
      ) : (
        <View style={styles.listening}>
          <ShazamListeningIndicator />
          <Text variant="title" style={styles.listeningTitle}>
            Listening…
          </Text>
          <Text
            variant="caption"
            style={[styles.listeningHint, { color: colors.subtle }]}
          >
            Point your phone toward the music
          </Text>
          <Pressable
            onPress={dismiss}
            style={({ pressed }) => [
              styles.cancelButton,
              { borderColor: colors.separator, opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Text variant="body" style={{ color: colors.text }}>
              Cancel
            </Text>
          </Pressable>
        </View>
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

function CenteredState({
  icon,
  title,
  body,
  primaryLabel,
  onPrimary,
  secondaryLabel,
  onSecondary,
}: {
  icon: IconKey;
  title: string;
  body: string;
  primaryLabel: string;
  onPrimary: () => void;
  secondaryLabel: string;
  onSecondary: () => void;
}) {
  const colors = useColors();
  return (
    <View style={styles.centered}>
      <AppIcon name={icon} size={48} color={colors.subtle} />
      <Text variant="title" style={styles.centeredTitle}>
        {title}
      </Text>
      <Text
        variant="caption"
        style={[styles.centeredBody, { color: colors.subtle }]}
      >
        {body}
      </Text>
      <Pressable
        onPress={onPrimary}
        style={({ pressed }) => [
          styles.primaryButton,
          { backgroundColor: colors.brand, opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <Text
          variant="body"
          style={[
            styles.primaryButtonText,
            { color: colors.buttonPrimaryText },
          ]}
        >
          {primaryLabel}
        </Text>
      </Pressable>
      <Pressable
        onPress={onSecondary}
        style={({ pressed }) => [
          styles.secondaryButton,
          { opacity: pressed ? 0.6 : 1 },
        ]}
      >
        <Text variant="caption" style={{ color: colors.subtle }}>
          {secondaryLabel}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingTop: 8,
    paddingBottom: 24,
  },
  listening: {
    alignItems: "center",
    paddingTop: 16,
    gap: 8,
  },
  listeningTitle: {
    ...Fonts.bold,
    fontSize: 22,
  },
  listeningHint: {
    textAlign: "center",
  },
  cancelButton: {
    marginTop: 24,
    paddingVertical: 12,
    paddingHorizontal: 40,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  centered: {
    alignItems: "center",
    paddingHorizontal: 32,
    paddingTop: 24,
    gap: 10,
  },
  centeredTitle: {
    ...Fonts.bold,
    fontSize: 20,
    textAlign: "center",
    marginTop: 4,
  },
  centeredBody: {
    textAlign: "center",
  },
  primaryButton: {
    marginTop: 16,
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: 10,
    alignItems: "center",
  },
  primaryButtonText: {
    ...Fonts.semiBold,
  },
  secondaryButton: {
    marginTop: 4,
    paddingVertical: 8,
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

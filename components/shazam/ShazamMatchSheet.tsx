import { useCallback, useEffect, useState } from "react";
import { StyleSheet } from "react-native";
import {
  AppSheet,
  AppSheetScrollView,
  type Sheet,
} from "@/components/ui/AppSheet";
import { IS_IOS } from "@/constants/platform";
import type { ShazamMatch } from "@/modules/shazam";
import { ShazamMatchResult, type ReleaseRoute } from "./ShazamMatchResult";

type Props = {
  sheet: Sheet;
  /** Kept while the sheet closes, so its content doesn't empty first. */
  match: ShazamMatch | null;
  onViewArtist: (mbid: string, name: string) => void;
  onViewRelease: (params: ReleaseRoute) => void;
  onSearchManually: (query: string) => void;
};

/** A match from the Shazam history, shown as the Shazam sheet showed it. */
export function ShazamMatchSheet({ sheet, match, ...props }: Props) {
  const [expanded, setExpanded] = useState(false);

  return (
    <AppSheet
      sheet={sheet}
      // As in ShazamSheet: Android keeps the height a sheet opened at.
      snapPoints={IS_IOS && expanded ? ["full"] : ["half", "full"]}
    >
      {match ? (
        <SavedMatch
          key={`${match.shazamId ?? match.isrc ?? ""}:${match.title}:${match.artist ?? ""}`}
          sheet={sheet}
          match={match}
          onExpand={setExpanded}
          {...props}
        />
      ) : null}
    </AppSheet>
  );
}

function SavedMatch({
  sheet,
  match,
  onExpand,
  onViewArtist,
  onViewRelease,
  onSearchManually,
}: Omit<Props, "match"> & {
  match: ShazamMatch;
  onExpand: (expanded: boolean) => void;
}) {
  const { close } = sheet;

  // The next opening starts compact.
  useEffect(() => () => onExpand(false), [onExpand]);

  // Each leaves the page, so it waits for the sheet to go.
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

  return (
    <AppSheetScrollView contentContainerStyle={styles.content}>
      <ShazamMatchResult
        match={match}
        onViewArtist={handleViewArtist}
        onViewRelease={handleViewRelease}
        onSearchManually={handleSearchManually}
        onResolved={onExpand}
      />
    </AppSheetScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingTop: 8,
    paddingBottom: 24,
  },
});

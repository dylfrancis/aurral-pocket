import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import type { CloseThen } from "@/components/ui/AppSheet";
import { AppIcon } from "@/components/ui/AppIcon";
import { SheetAction } from "@/components/ui/SheetAction";
import { useSongAdd } from "@/hooks/library/use-add-track-to-library";
import { useColors } from "@/hooks/use-colors";
import type { TrackDownloadRequest } from "@/lib/api/library";

const ICON_SIZE = 20;
const TARGET_SIZE = 32;

/** A song a row or its sheet offers to add to the Library. */
export type LibraryRequest = {
  request: TrackDownloadRequest;
  /** Sent under this key instead of the song's own, such as a job's id. */
  requestKey?: string;
  /** A release group whose whole-album download brings this song too. */
  albumMbid?: string | null;
};

/**
 * A row's Add to Library. A spinner while the song is sent, and until its
 * download lands. Nothing offline or without the permission to add.
 */
export const AddToLibraryButton = React.memo(function AddToLibraryButton({
  song,
  title,
}: {
  song: LibraryRequest;
  /** The row's title, for screen readers. */
  title: string;
}) {
  const colors = useColors();
  const { canAdd, state, add } = useSongAdd(song.request, song);
  if (!canAdd) return null;

  if (state !== "idle") {
    return (
      <View
        style={styles.target}
        accessible
        accessibilityLabel={
          state === "sending"
            ? `Adding ${title} to your Library`
            : `Downloading ${title}`
        }
      >
        <ActivityIndicator size="small" color={colors.subtle} />
      </View>
    );
  }
  return (
    <Pressable
      onPress={add}
      // Rows can be only 40pt tall, so the button borrows the space around it.
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={`Add ${title} to Library`}
      style={({ pressed }) => [styles.target, { opacity: pressed ? 0.5 : 1 }]}
    >
      <AppIcon name="addToLibrary" size={ICON_SIZE} color={colors.brand} />
    </Pressable>
  );
});

/** The same, as a sheet's action. */
export function AddToLibraryAction({
  song,
  closeThen,
}: {
  song: LibraryRequest;
  closeThen: CloseThen;
}) {
  const { canAdd, state, add } = useSongAdd(song.request, song);
  if (!canAdd) return null;
  return (
    <SheetAction
      icon="addToLibrary"
      label={state === "downloading" ? "Downloading…" : "Add to Library"}
      disabled={state !== "idle"}
      onPress={closeThen(add)}
    />
  );
}

const styles = StyleSheet.create({
  target: {
    width: TARGET_SIZE,
    height: TARGET_SIZE,
    alignItems: "center",
    justifyContent: "center",
  },
});

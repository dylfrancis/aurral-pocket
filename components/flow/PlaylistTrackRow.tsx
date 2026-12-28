import { QualityBadge } from "@/components/library/QualityBadge";
import React, { useMemo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AddToLibraryButton } from "@/components/library/AddToLibraryButton";
import { CoverArtImage } from "@/components/library/CoverArtImage";
import { SwipeToQueue } from "@/components/library/SwipeToQueue";
import { TrackIndexSlot } from "@/components/library/TrackIndexSlot";
import { TrackMenuButton } from "@/components/library/TrackMenuButton";
import { PreviewTag } from "@/components/ui/PreviewTag";
import { TrackTitle } from "@/components/ui/TrackTitle";
import { Text } from "@/components/ui/Text";
import { StatusBadge } from "./StatusBadge";
import { SongMarks, useSongMarks } from "@/components/library/SongMarks";
import { UNPLAYABLE_OPACITY } from "@/constants/theme";
import type { QueuePlace } from "@/hooks/library/use-queue-actions";
import { useNoPreview } from "@/hooks/player/use-no-preview";
import { useTrackPlayback } from "@/hooks/player/use-track-playback";
import { IS_IOS } from "@/constants/platform";
import { trackFavoriteOf } from "@/lib/api/library";
import { jobLibraryRequest } from "@/lib/library-downloads";
import { isPreviewJob, librarySongField } from "@/lib/player/track-item";
import { isLibraryAddableJob } from "@/lib/track-job-controls";
import type { FlowJob } from "@/lib/types/flow";
import { useColors } from "@/hooks/use-colors";

const COVER_SIZE = 44;

type Props = {
  job: FlowJob;
  position: number;
  /** The list's highest number, which sets how wide the number's slot is. */
  highestNumber: number;
  onPress?: () => void;
  /** Opens the track's sheet from ⋯ and from a long press. */
  onMenuPress?: (job: FlowJob) => void;
  /** From a swipe on the row. Omitted, the row doesn't swipe. */
  onQueue?: (job: FlowJob, place: QueuePlace) => void;
  /** Shows ↓ before the artist once the track is on the phone. */
  markSaved?: boolean;
  /** Offers Add to Library on a track the Library doesn't have. */
  offerLibraryAdd?: boolean;
  /** Says why a flow picked the track, after the artist. */
  showReason?: boolean;
};

export const PlaylistTrackRow = React.memo(function PlaylistTrackRow({
  job,
  position,
  highestNumber,
  onPress,
  onMenuPress,
  onQueue,
  markSaved = false,
  offerLibraryAdd = false,
  showReason = false,
}: Props) {
  const colors = useColors();
  const { isCurrent, isPlaying, isLoading } = useTrackPlayback(job.id);
  const isPreview = isPreviewJob(job);
  const { noPreview, orExplain } = useNoPreview(
    isPreview
      ? {
          artist: job.artistName,
          title: job.trackName,
          durationMs: job.durationMs,
        }
      : null,
  );
  // Sent under the job's id, so a moved file marks this row owned.
  const libraryRequest = useMemo(
    () =>
      offerLibraryAdd && isLibraryAddableJob(job)
        ? { request: jobLibraryRequest(job), requestKey: job.id }
        : null,
    [offerLibraryAdd, job],
  );
  const song = useMemo(
    () => ({
      favorite: trackFavoriteOf(job.favoriteId),
      trackMbid: job.trackMbid,
    }),
    [job.favoriteId, job.trackMbid],
  );
  const marks = useSongMarks(song, markSaved ? job.id : null);

  return (
    <SwipeToQueue
      rowKey={job.id}
      onQueue={
        onQueue && !noPreview ? (place) => onQueue(job, place) : undefined
      }
    >
      <View style={[styles.row, { borderBottomColor: colors.separator }]}>
        {/* The menu sits outside the pressable, so opening it can't also play
          the track. */}
        <Pressable
          onPress={onPress ? () => orExplain(onPress) : undefined}
          onLongPress={onMenuPress ? () => onMenuPress(job) : undefined}
          disabled={!onPress && !onMenuPress}
          style={({ pressed }) => [
            styles.content,
            noPreview ? { opacity: UNPLAYABLE_OPACITY } : null,
            pressed && onPress ? { opacity: 0.6 } : null,
          ]}
        >
          <TrackIndexSlot
            number={position}
            highestNumber={highestNumber}
            isCurrent={isCurrent}
            isPlaying={isPlaying}
            isLoading={isPreview && isLoading}
          />
          <CoverArtImage
            type="album"
            mbid={job.albumMbid ?? ""}
            coverUrl={job.artworkUrl}
            hints={{
              artistName: job.artistName,
              albumTitle: job.albumName ?? undefined,
            }}
            size={COVER_SIZE}
            borderRadius={6}
          />
          <View style={styles.body}>
            <TrackTitle title={job.trackName} isCurrent={isCurrent} />
            <View style={styles.captionLine}>
              <SongMarks {...marks} />
              {isPreview ? <PreviewTag /> : null}
              <Text variant="caption" numberOfLines={1} style={styles.caption}>
                {showReason && job.reason
                  ? `${job.artistName} · ${job.reason}`
                  : job.artistName}
              </Text>
            </View>
          </View>
          {job.status !== "done" ? (
            <StatusBadge status={job.status} />
          ) : (
            <QualityBadge
              {...librarySongField(null, job)}
              track={{
                quality: job.qualityFormat,
                streamFormat: job.streamFormat,
                bitrateKbps: job.qualityBitrateKbps,
              }}
            />
          )}
        </Pressable>
        {/* Outside the pressable too, so adding can't also play the track. */}
        {libraryRequest ? (
          <AddToLibraryButton song={libraryRequest} title={job.trackName} />
        ) : null}
        {/* An empty slot keeps the status chip in line with rows that have ⋯. */}
        <View style={styles.menu}>
          {onMenuPress ? (
            <TrackMenuButton
              trackName={job.trackName}
              onPress={() => onMenuPress(job)}
            />
          ) : null}
        </View>
      </View>
    </SwipeToQueue>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 4,
  },
  content: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    gap: 8,
  },
  body: {
    flex: 1,
    gap: 2,
  },
  captionLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  caption: {
    flexShrink: 1,
  },
  // The slot is wider than its glyph, so it overlaps the row's padding to
  // keep the glyph near the edge.
  menu: {
    width: IS_IOS ? 44 : 48,
    marginRight: -12,
    alignItems: "center",
    justifyContent: "center",
  },
});

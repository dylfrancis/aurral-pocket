import { StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import { ActionsSheet } from "@/components/actions/ActionsSheet";
import type { Sheet } from "@/components/ui/AppSheet";
import { SheetAction } from "@/components/ui/SheetAction";
import { Text } from "@/components/ui/Text";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import { useActivityJobControls } from "@/hooks/activity/use-activity-job-controls";
import { useCancelAurralAlbum } from "@/hooks/activity/use-cancel-aurral-album";
import {
  confirmStopDownload,
  useRetryTrackDownload,
  useStopTrackDownload,
} from "@/hooks/flow/use-track-job-controls";
import { Fonts } from "@/constants/theme";
import { stoppableAlbumId } from "@/lib/activity-views";
import { confirmDestructive } from "@/lib/feedback";
import type { DownloadStatusValue } from "@/lib/types/library";
import type { ActivityItem } from "@/lib/types/activity";
import { useColors } from "@/hooks/use-colors";

type RequestActionsSheetProps = {
  sheet: Sheet;
  request: ActivityItem | null;
  downloadStatus?: DownloadStatusValue;
};

export function ActivityActionsSheet({
  sheet,
  request,
  downloadStatus,
}: RequestActionsSheetProps) {
  const colors = useColors();
  const hasPermission = useHasPermission();
  const cancelMutation = useCancelAurralAlbum();
  const stopTrackMutation = useStopTrackDownload();
  const retryTrackMutation = useRetryTrackDownload();
  const jobControlsFor = useActivityJobControls();

  const trackJob = request ? jobControlsFor(request) : null;

  const libraryAlbumId = request
    ? stoppableAlbumId(request, downloadStatus)
    : null;
  const canStop = !!libraryAlbumId && hasPermission("addAlbum");

  const close = () => sheet.close();

  const handleStop = () => {
    if (!request || !libraryAlbumId || !canStop) return;
    confirmDestructive({
      title: request.albumName
        ? `Stop Downloading “${request.albumName}”?`
        : "Stop Downloading This Album?",
      confirm: "Stop",
      onConfirm: () =>
        cancelMutation.mutate(libraryAlbumId, { onSettled: close }),
    });
  };

  const handleRetryTrack = () => {
    if (!trackJob) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    retryTrackMutation.mutate(trackJob.jobId, { onSettled: close });
  };

  const handleStopTrack = () => {
    if (!trackJob) return;
    confirmStopDownload(trackJob.trackName, () =>
      stopTrackMutation.mutate(trackJob.jobId, { onSettled: close }),
    );
  };

  return (
    <ActionsSheet sheet={sheet}>
      {request && (
        <View style={styles.header}>
          <Text
            variant="subtitle"
            numberOfLines={1}
            style={[styles.title, { color: colors.text }]}
          >
            {trackJob ? trackJob.trackName : request.albumName}
          </Text>
          <Text variant="caption" numberOfLines={1}>
            {request.artistName}
          </Text>
        </View>
      )}

      {canStop && (
        <SheetAction
          icon="stopDownload"
          label="Stop Download"
          destructive
          pending={cancelMutation.isPending}
          onPress={handleStop}
        />
      )}

      {trackJob && (
        <SheetAction
          icon="refresh"
          label={trackJob.restarts ? "Restart Download" : "Retry Download"}
          pending={retryTrackMutation.isPending}
          onPress={handleRetryTrack}
        />
      )}

      {trackJob?.canStop && (
        <SheetAction
          icon="stopDownload"
          label="Stop Download"
          destructive
          pending={stopTrackMutation.isPending}
          onPress={handleStopTrack}
        />
      )}
    </ActionsSheet>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingVertical: 8,
    gap: 2,
  },
  title: {
    ...Fonts.semiBold,
  },
});

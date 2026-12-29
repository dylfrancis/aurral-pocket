import { StyleSheet, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Button } from "@/components/ui/Button";
import {
  useApproveBlockedJob,
  useDenyBlockedJob,
} from "@/hooks/activity/use-review-job";
import { stopReviewPreview } from "@/lib/player/review-preview";
import { useColors } from "@/hooks/use-colors";

type ReviewActionsProps = {
  jobId: string;
};

export function ReviewActions({ jobId }: ReviewActionsProps) {
  const colors = useColors();
  const approve = useApproveBlockedJob();
  const deny = useDenyBlockedJob();

  const busy = approve.isPending || deny.isPending;

  return (
    <View style={styles.row}>
      <Button
        title="Deny"
        icon="close"
        variant="outline"
        size="small"
        color={colors.error}
        accessibilityLabel="Deny download"
        loading={deny.isPending}
        disabled={busy}
        onPress={() => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
          stopReviewPreview(jobId);
          deny.mutate(jobId);
        }}
        style={styles.button}
      />
      <Button
        title="Approve"
        icon="check"
        size="small"
        accessibilityLabel="Approve download"
        loading={approve.isPending}
        disabled={busy}
        haptic={false}
        onPress={() => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          stopReviewPreview(jobId);
          approve.mutate(jobId);
        }}
        style={styles.button}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: 8,
    marginTop: 8,
  },
  button: {
    minWidth: 96,
  },
});

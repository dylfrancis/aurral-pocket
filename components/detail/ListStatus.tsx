import { ActivityIndicator, StyleSheet } from "react-native";

import { EmptyState } from "@/components/library/EmptyState";
import { Text } from "@/components/ui/Text";
import { useColors } from "@/hooks/use-colors";

type ListStatusProps = {
  /** Shows the spinner, ahead of the error and the message. */
  loading?: boolean;
  /** A failed load, said with Try Again. */
  error?: { message: string; onRetry: () => void } | false;
  /** Said when there's nothing to list. */
  message: string;
};

/**
 * What a detail page shows in place of its rows: a spinner while they load,
 * a failed load with Try Again, or a line saying there are none.
 */
export function ListStatus({ loading, error, message }: ListStatusProps) {
  const colors = useColors();
  if (loading) {
    return <ActivityIndicator style={styles.loader} color={colors.brand} />;
  }
  if (error) {
    return (
      <EmptyState
        icon="offline"
        message={error.message}
        actionLabel="Try Again"
        onAction={error.onRetry}
      />
    );
  }
  return (
    <Text variant="caption" style={styles.message}>
      {message}
    </Text>
  );
}

const styles = StyleSheet.create({
  loader: {
    paddingVertical: 32,
  },
  message: {
    textAlign: "center",
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
});

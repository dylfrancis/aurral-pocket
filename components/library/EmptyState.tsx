import { StyleSheet, View } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import type { IconKey } from "@/constants/icons";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import { useColors } from "@/hooks/use-colors";

type EmptyStateProps = {
  icon?: IconKey;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
};

export function EmptyState({
  icon = "song",
  message,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  const colors = useColors();

  return (
    <View style={styles.container}>
      <AppIcon name={icon} size={48} color={colors.subtle} />
      <Text variant="subtitle" style={styles.message}>
        {message}
      </Text>
      {actionLabel && onAction && (
        <Button
          title={actionLabel}
          fill={false}
          onPress={onAction}
          style={styles.button}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: 64,
    gap: 12,
  },
  message: {
    textAlign: "center",
    paddingHorizontal: 32,
  },
  button: {
    marginTop: 8,
    paddingHorizontal: 24,
  },
});

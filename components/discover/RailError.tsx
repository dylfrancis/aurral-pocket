import { StyleSheet, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { SectionHeader } from "@/components/ui/SectionHeader";
import { Text } from "@/components/ui/Text";

type Props = {
  title: string;
  message: string;
  onRetry: () => void;
};

/** A rail's title over a failed load, with Try Again. */
export function RailError({ title, message, onRetry }: Props) {
  return (
    <View style={styles.rail}>
      <SectionHeader title={title} />
      <View style={styles.row}>
        <Text variant="caption">{message}</Text>
        <Button variant="inline" title="Try Again" onPress={onRetry} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  rail: {
    paddingTop: 12,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
  },
});

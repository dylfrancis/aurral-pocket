import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import type { IconKey } from "@/constants/icons";
import { Fonts } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";

type SheetMessageAction = { label: string; onPress: () => void };

/**
 * A sheet's message in place of results: waiting, a refusal, a permission to
 * give. `secondary` is the way out: an outlined button alone, such as Cancel,
 * or a plain link under `primary`, such as Done.
 */
export function SheetMessage({
  icon,
  art,
  eyebrow,
  title,
  body,
  primary,
  secondary,
}: {
  icon?: IconKey;
  /** In place of the icon, such as a spinner. */
  art?: ReactNode;
  /** A small line over the art, such as where a link is from. */
  eyebrow?: string;
  title?: string;
  body: string;
  primary?: SheetMessageAction;
  secondary: SheetMessageAction;
}) {
  const colors = useColors();
  return (
    <View style={styles.container}>
      {eyebrow ? (
        <Text
          variant="caption"
          style={[styles.eyebrow, { color: colors.brand }]}
        >
          {eyebrow}
        </Text>
      ) : null}
      {art ??
        (icon ? <AppIcon name={icon} size={48} color={colors.subtle} /> : null)}
      {title ? (
        <Text variant="title" style={styles.title}>
          {title}
        </Text>
      ) : null}
      <Text variant="caption" style={[styles.body, { color: colors.subtle }]}>
        {body}
      </Text>
      {primary ? (
        <>
          <Button
            title={primary.label}
            size="medium"
            onPress={primary.onPress}
            style={styles.primaryButton}
          />
          <Button
            title={secondary.label}
            variant="inline"
            size="small"
            color={colors.subtle}
            onPress={secondary.onPress}
          />
        </>
      ) : (
        <Button
          title={secondary.label}
          variant="outline"
          size="medium"
          onPress={secondary.onPress}
          style={styles.outlineButton}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    paddingHorizontal: 32,
    paddingTop: 24,
    gap: 10,
  },
  eyebrow: {
    ...Fonts.semiBold,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  title: {
    ...Fonts.bold,
    fontSize: 20,
    textAlign: "center",
    marginTop: 4,
  },
  body: {
    textAlign: "center",
  },
  primaryButton: {
    marginTop: 16,
    paddingHorizontal: 32,
  },
  outlineButton: {
    marginTop: 16,
    paddingHorizontal: 40,
  },
});

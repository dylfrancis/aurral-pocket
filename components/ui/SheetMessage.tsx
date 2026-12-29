import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import { Text } from "@/components/ui/Text";
import type { IconKey } from "@/constants/icons";
import { Fonts, Radius } from "@/constants/theme";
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
          <Pressable
            accessibilityRole="button"
            onPress={primary.onPress}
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
              {primary.label}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={secondary.onPress}
            style={({ pressed }) => [
              styles.linkButton,
              { opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Text variant="caption" style={{ color: colors.subtle }}>
              {secondary.label}
            </Text>
          </Pressable>
        </>
      ) : (
        <Pressable
          accessibilityRole="button"
          onPress={secondary.onPress}
          style={({ pressed }) => [
            styles.outlineButton,
            { borderColor: colors.separator, opacity: pressed ? 0.6 : 1 },
          ]}
        >
          <Text variant="body" style={{ color: colors.text }}>
            {secondary.label}
          </Text>
        </Pressable>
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
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: Radius.round,
    alignItems: "center",
  },
  primaryButtonText: {
    ...Fonts.semiBold,
  },
  linkButton: {
    marginTop: 4,
    paddingVertical: 8,
  },
  outlineButton: {
    marginTop: 16,
    paddingVertical: 12,
    paddingHorizontal: 40,
    borderRadius: Radius.round,
    borderWidth: StyleSheet.hairlineWidth,
  },
});

import { Children, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";

/** Rows grouped as Settings groups them, a caption above and a note below. */
export function FlowFormSection({
  title,
  meta,
  footer,
  children,
}: {
  title?: string;
  /** On the title's line, at its end, such as the flow's track total. */
  meta?: string;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const colors = useColors();
  const rows = Children.toArray(children);

  return (
    <View style={styles.section}>
      {title ? (
        <View style={styles.header}>
          <Text variant="caption" style={styles.title}>
            {title.toUpperCase()}
          </Text>
          {meta ? <Text variant="caption">{meta}</Text> : null}
        </View>
      ) : null}
      <View style={[styles.group, { backgroundColor: colors.card }]}>
        {rows.map((row, index) => (
          <View
            key={index}
            style={
              index > 0
                ? {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: colors.separator,
                  }
                : undefined
            }
          >
            {row}
          </View>
        ))}
      </View>
      {typeof footer === "string" ? (
        <Text variant="caption" style={styles.footer}>
          {footer}
        </Text>
      ) : (
        footer
      )}
    </View>
  );
}

/**
 * A label with optional help, and its control at the row's end, or below with
 * `stacked`. `nested` indents a row that belongs to the one above.
 */
export function FlowFormRow({
  label,
  help,
  muted = false,
  stacked = false,
  nested = false,
  children,
}: {
  label: string;
  help?: string;
  muted?: boolean;
  stacked?: boolean;
  nested?: boolean;
  children?: ReactNode;
}) {
  const colors = useColors();
  const copy = (
    <View style={stacked ? undefined : styles.copy}>
      <Text
        variant="body"
        style={{ color: muted ? colors.subtle : colors.text }}
      >
        {label}
      </Text>
      {help ? <Text variant="caption">{help}</Text> : null}
    </View>
  );

  return (
    <View
      style={[
        stacked ? styles.stacked : styles.row,
        nested && { paddingLeft: 32, backgroundColor: colors.surfaceMid },
      ]}
    >
      {copy}
      {children}
    </View>
  );
}

export function FlowFormNote({
  tone,
  children,
}: {
  tone: "warning" | "error";
  children: string;
}) {
  const colors = useColors();
  return (
    <Text
      variant="caption"
      style={[
        styles.note,
        { color: tone === "error" ? colors.error : colors.warning },
      ]}
    >
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 6,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    paddingHorizontal: 16,
  },
  title: {
    ...Fonts.medium,
    letterSpacing: 0.4,
  },
  group: {
    borderRadius: 12,
    borderCurve: "continuous",
    overflow: "hidden",
  },
  footer: {
    paddingHorizontal: 16,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  stacked: {
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  copy: {
    flex: 1,
    gap: 2,
  },
  note: {
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
});

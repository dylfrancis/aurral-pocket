import { Fragment } from "react";
import { StyleSheet, View } from "react-native";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import type { FieldErrors } from "react-hook-form";
import { Text } from "@/components/ui/Text";
import { Separator } from "@/components/ui/Separator";
import { Input } from "@/components/ui/Input";
import { useColors } from "@/hooks/use-colors";
import { newHeaderRow, type HeaderRow } from "@/lib/custom-headers";

const REMOVE_SIZE = 22;

type HeaderFieldErrors = FieldErrors<{ headers: HeaderRow[] }>["headers"];

export function headerRowMessages(
  errors: HeaderFieldErrors,
  count: number,
): (string | undefined)[] {
  return Array.from(
    { length: count },
    (_, index) =>
      errors?.[index]?.name?.message ?? errors?.[index]?.value?.message,
  );
}

type Props = {
  rows: HeaderRow[];
  onChange: (rows: HeaderRow[]) => void;
  errors?: (string | undefined)[];
  editable?: boolean;
};

export function CustomHeadersEditor({
  rows,
  onChange,
  errors = [],
  editable = true,
}: Props) {
  const colors = useColors();

  const updateRow = (id: string, patch: Partial<HeaderRow>) =>
    onChange(rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));

  return (
    <View>
      {rows.map((row, index) => (
        <Fragment key={row.id}>
          {index > 0 ? <Separator style={styles.separator} /> : null}
          <View style={styles.row}>
            <View style={styles.fields}>
              <Input
                placeholder="Header name"
                value={row.name}
                onChangeText={(name) => updateRow(row.id, { name })}
                editable={editable}
                accessibilityLabel="Header name"
              />
              <Input
                placeholder="Value"
                value={row.value}
                onChangeText={(value) => updateRow(row.id, { value })}
                secureTextEntry
                // A secure field would otherwise offer to save a password.
                textContentType="none"
                autoComplete="off"
                editable={editable}
                accessibilityLabel={
                  row.name.trim() ? `Value for ${row.name.trim()}` : "Value"
                }
              />
            </View>
            <IconButton
              icon="removeFromList"
              size={REMOVE_SIZE}
              color={colors.subtle}
              accessibilityLabel={`Remove ${row.name.trim() || "header"}`}
              disabled={!editable}
              onPress={() => onChange(rows.filter(({ id }) => id !== row.id))}
              style={styles.remove}
            />
          </View>
          {errors[index] ? (
            <Text variant="error" style={styles.error}>
              {errors[index]}
            </Text>
          ) : null}
        </Fragment>
      ))}

      <Button
        title="Add Header"
        icon="add"
        variant="inline"
        disabled={!editable}
        onPress={() => onChange([...rows, newHeaderRow()])}
        style={styles.add}
      />
      <Text variant="caption" style={styles.hint}>
        Sent with every request to this server, never to other sites.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: 10,
  },
  fields: {
    flex: 1,
    gap: 8,
  },
  // Level with the name field, which is 50 tall.
  remove: {
    marginTop: (50 - REMOVE_SIZE) / 2,
  },
  separator: {
    marginVertical: 12,
  },
  error: {
    marginTop: 6,
  },
  // The icon lines up with the fields' edge.
  add: {
    alignSelf: "flex-start",
    paddingHorizontal: 0,
  },
  hint: {
    marginTop: 2,
  },
});

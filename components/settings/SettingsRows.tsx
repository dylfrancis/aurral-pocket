import { useCallback, useMemo, type ReactNode } from "react";
import { Icon, ListItem, Row, Text, type IconName } from "@expo/ui";
import * as Haptics from "expo-haptics";
import { formModifiers } from "@/components/settings/form-modifiers";
import { useColors } from "@/hooks/use-colors";
import { nativeIcon } from "@/constants/icons";

const CHEVRON = nativeIcon("chevronForward");
const CHECK = nativeIcon("check");

export type SettingsRowProps = {
  key?: string;
  label: string;
  icon?: IconName;
  /** Drawn where the icon goes. */
  leading?: ReactNode;
  subtitle?: string;
  value?: string | null;
  /** Checks the row, ahead of what else trails it. */
  selected?: boolean;
  trailing?: ReactNode;
  onPress?: () => void;
  /** Draws the chevron of a row that opens a page. */
  opensPage?: boolean;
  destructive?: boolean;
  /** A button row: the label takes the tint. */
  action?: boolean;
  disabled?: boolean;
};

/**
 * Builds the rows of a Settings page. A section styles its rows by checking
 * that each child is a `ListItem`, and Android wraps anything else in a
 * second row, so this hands back the `ListItem` itself, not a component.
 */
export function useSettingsRow() {
  const colors = useColors();
  const { row: modifiers } = useMemo(() => formModifiers(colors), [colors]);

  return useCallback(
    ({
      key,
      label,
      icon,
      leading,
      subtitle,
      value,
      selected,
      trailing,
      onPress,
      opensPage,
      destructive,
      action,
      disabled,
    }: SettingsRowProps) => {
      const tint = destructive ? colors.error : colors.brand;
      const labelColor = disabled
        ? colors.tertiary
        : destructive || action
          ? tint
          : colors.text;
      const hasTrailing =
        !!value || !!selected || trailing != null || !!opensPage;

      return (
        <ListItem
          key={key ?? label}
          modifiers={modifiers}
          onPress={disabled ? undefined : onPress}
          leading={icon ? <Icon name={icon} size={20} color={tint} /> : leading}
          supportingText={
            subtitle ? (
              <Text
                numberOfLines={1}
                textStyle={{ fontSize: 13, color: colors.subtle }}
              >
                {subtitle}
              </Text>
            ) : undefined
          }
          trailing={
            hasTrailing ? (
              <Row spacing={6} alignment="center">
                {value ? (
                  <Text numberOfLines={1} textStyle={{ color: colors.subtle }}>
                    {value}
                  </Text>
                ) : null}
                {selected ? (
                  <Icon
                    name={CHECK}
                    size={16}
                    color={colors.brand}
                    accessibilityLabel="Selected"
                  />
                ) : null}
                {trailing}
                {opensPage ? (
                  <Icon name={CHEVRON} size={14} color={colors.tertiary} />
                ) : null}
              </Row>
            ) : undefined
          }
        >
          <Text textStyle={{ color: labelColor }}>{label}</Text>
        </ListItem>
      );
    },
    [colors, modifiers],
  );
}

type ChoiceRowProps = Omit<SettingsRowProps, "selected" | "onPress"> & {
  selected: boolean;
  onPick: () => void;
};

/** Builds the rows of a list to pick one from. Picking the checked one again does nothing. */
export function useChoiceRow() {
  const row = useSettingsRow();
  return ({ selected, onPick, ...props }: ChoiceRowProps) =>
    row({
      ...props,
      selected,
      onPress: () => {
        if (selected) return;
        Haptics.selectionAsync();
        onPick();
      },
    });
}

/**
 * A section's footer text, as the child of `FieldGroup.SectionFooter`: the
 * section finds its footer by that element's type, so it can't be wrapped.
 */
export function SettingsNote({
  children,
  tone,
}: {
  children: string;
  tone?: "warning";
}) {
  const colors = useColors();
  return (
    <Text
      textStyle={{
        fontSize: 13,
        color: tone === "warning" ? colors.warning : colors.subtle,
      }}
    >
      {children}
    </Text>
  );
}

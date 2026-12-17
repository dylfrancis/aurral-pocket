import { Button, Divider, Image, Menu } from "@expo/ui/swift-ui";
import {
  accessibilityLabel as accessibilityLabelModifier,
  contentShape,
  disabled,
  frame,
  shapes,
} from "@expo/ui/swift-ui/modifiers";
import { Fragment } from "react";
import { Pressable, StyleSheet } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import { ThemedHost } from "@/components/ui/ThemedHost";
import { useColors } from "@/hooks/use-colors";
import { sfSymbol } from "@/constants/icons";
import type { RowMenuProps } from "./row-menu";

const TRIGGER = { width: 40, height: 44 };
const GLYPH_SIZE = 18;
/**
 * SymbolView draws a symbol about a tenth smaller than SwiftUI does at the
 * same size, so the stand-in's ⋯ is set larger to match the real one.
 */
const STAND_IN_GLYPH_SIZE = 20;

/** A ⋯ button at the end of a row that opens SwiftUI's menu. */
export function RowMenu({
  accessibilityLabel,
  actions,
  triggerColor,
  ready = true,
  onPressBeforeReady,
}: RowMenuProps) {
  const colors = useColors();
  const color = triggerColor ?? colors.subtle;
  if (!ready) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPressBeforeReady}
        style={styles.trigger}
      >
        <AppIcon name="more" size={STAND_IN_GLYPH_SIZE} color={color} />
      </Pressable>
    );
  }
  return (
    <ThemedHost matchContents ignoreSafeArea="all">
      <Menu
        label={
          <Image
            systemName={sfSymbol("more")}
            size={GLYPH_SIZE}
            color={color}
            modifiers={[
              frame(TRIGGER),
              contentShape(shapes.rectangle()),
              accessibilityLabelModifier(accessibilityLabel),
            ]}
          />
        }
      >
        {actions.map((action) => (
          <Fragment key={action.key}>
            {action.separatorBefore ? <Divider /> : null}
            <Button
              label={action.label}
              systemImage={sfSymbol(action.icon)}
              role={action.destructive ? "destructive" : undefined}
              modifiers={action.disabled ? [disabled(true)] : undefined}
              onPress={action.onPress}
            />
          </Fragment>
        ))}
      </Menu>
    </ThemedHost>
  );
}

const styles = StyleSheet.create({
  trigger: {
    ...TRIGGER,
    alignItems: "center",
    justifyContent: "center",
  },
});

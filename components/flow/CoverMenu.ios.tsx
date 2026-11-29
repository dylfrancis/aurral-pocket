import { Fragment, type ComponentProps } from "react";
import { Host } from "@expo/ui";
import { Button, Divider, Menu, Spacer, Text, VStack } from "@expo/ui/swift-ui";
import {
  accessibilityLabel as accessibilityLabelModifier,
  contentShape,
  disabled as disabledModifier,
  font,
  foregroundStyle,
  frame,
  shapes,
} from "@expo/ui/swift-ui/modifiers";
import { useColors } from "@/hooks/use-colors";
import { useColorScheme } from "@/hooks/use-color-scheme";
import type { CoverMenuProps } from "./cover-menu";

type SFSymbol = NonNullable<ComponentProps<typeof Button>["systemImage"]>;

/**
 * SwiftUI's menu, opened from the cover or the label under it. The square is
 * empty: the art is drawn over it and lets touches through.
 */
export function CoverMenu({ size, label, actions, disabled }: CoverMenuProps) {
  const scheme = useColorScheme();
  const colors = useColors();
  return (
    <Host matchContents ignoreSafeArea="all" colorScheme={scheme}>
      <Menu
        label={
          <VStack
            spacing={12}
            modifiers={[
              contentShape(shapes.rectangle()),
              accessibilityLabelModifier(label),
            ]}
          >
            <Spacer modifiers={[frame({ width: size, height: size })]} />
            <Text
              modifiers={[
                font({ size: 15, weight: "semibold" }),
                foregroundStyle(colors.brand),
              ]}
            >
              {label}
            </Text>
          </VStack>
        }
        modifiers={disabled ? [disabledModifier(true)] : undefined}
      >
        {actions.map((action) => (
          <Fragment key={action.key}>
            {action.separatorBefore ? <Divider /> : null}
            <Button
              label={action.label}
              systemImage={action.systemImage as SFSymbol}
              role={action.destructive ? "destructive" : undefined}
              modifiers={action.disabled ? [disabledModifier(true)] : undefined}
              onPress={action.onPress}
            />
          </Fragment>
        ))}
      </Menu>
    </Host>
  );
}

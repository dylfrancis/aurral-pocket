import { Host } from "@expo/ui";
import { Button, Divider, Image, Menu } from "@expo/ui/swift-ui";
import {
  accessibilityLabel as accessibilityLabelModifier,
  contentShape,
  disabled,
  frame,
  shapes,
} from "@expo/ui/swift-ui/modifiers";
import { Fragment, type ComponentProps } from "react";
import { useColors } from "@/hooks/use-colors";
import { useColorScheme } from "@/hooks/use-color-scheme";
import type { RowMenuProps } from "./row-menu";

type SFSymbol = NonNullable<ComponentProps<typeof Button>["systemImage"]>;

/** A ⋯ button at the end of a row that opens SwiftUI's menu. */
export function RowMenu({
  accessibilityLabel,
  actions,
  triggerColor,
}: RowMenuProps) {
  const scheme = useColorScheme();
  const colors = useColors();
  return (
    <Host matchContents ignoreSafeArea="all" colorScheme={scheme}>
      <Menu
        label={
          <Image
            systemName="ellipsis"
            size={18}
            color={triggerColor ?? colors.subtle}
            modifiers={[
              frame({ width: 40, height: 44 }),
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
              systemImage={action.systemImage as SFSymbol}
              role={action.destructive ? "destructive" : undefined}
              modifiers={action.disabled ? [disabled(true)] : undefined}
              onPress={action.onPress}
            />
          </Fragment>
        ))}
      </Menu>
    </Host>
  );
}

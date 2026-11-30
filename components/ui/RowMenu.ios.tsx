import { Host } from "@expo/ui";
import { Button, Divider, Image, Menu } from "@expo/ui/swift-ui";
import {
  accessibilityLabel as accessibilityLabelModifier,
  contentShape,
  disabled,
  frame,
  shapes,
} from "@expo/ui/swift-ui/modifiers";
import { Fragment } from "react";
import { useColors } from "@/hooks/use-colors";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { sfSymbol } from "@/constants/icons";
import type { RowMenuProps } from "./row-menu";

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
            systemName={sfSymbol("more")}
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
              systemImage={sfSymbol(action.icon)}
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

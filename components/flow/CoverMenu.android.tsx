import { Fragment, useState } from "react";
import { Host } from "@expo/ui";
import {
  Box,
  Column,
  DropdownMenu,
  DropdownMenuItem,
  HorizontalDivider,
  Icon,
  Text,
} from "@expo/ui/jetpack-compose";
import {
  clickable,
  semantics,
  size as sizeModifier,
} from "@expo/ui/jetpack-compose/modifiers";
import { useColors } from "@/hooks/use-colors";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { drawable } from "@/constants/icons";
import type { CoverMenuProps } from "./cover-menu";

// A clipped popup loses the status bar offset, so near the bottom of an
// edge-to-edge screen it detaches from its anchor.
const POPUP_PROPERTIES = { clippingEnabled: false };

/**
 * Compose's dropdown menu, opened from the cover or the label under it. The
 * square is empty: the art is drawn over it and lets touches through.
 */
export function CoverMenu({ size, label, actions, disabled }: CoverMenuProps) {
  const scheme = useColorScheme();
  const colors = useColors();
  const [expanded, setExpanded] = useState(false);

  return (
    <Host matchContents colorScheme={scheme}>
      <DropdownMenu
        expanded={expanded}
        onDismissRequest={() => setExpanded(false)}
        properties={POPUP_PROPERTIES}
      >
        <DropdownMenu.Trigger>
          <Column
            horizontalAlignment="center"
            verticalArrangement={{ spacedBy: 12 }}
            modifiers={[
              clickable(() => {
                if (!disabled) setExpanded(true);
              }),
              semantics({ contentDescription: label }),
            ]}
          >
            <Box modifiers={[sizeModifier(size, size)]} />
            <Text
              color={disabled ? colors.subtle : colors.brand}
              style={{ fontWeight: "600" }}
            >
              {label}
            </Text>
          </Column>
        </DropdownMenu.Trigger>
        <DropdownMenu.Items>
          {actions.map((action) => {
            const color = action.destructive ? colors.error : colors.text;
            return (
              <Fragment key={action.key}>
                {action.separatorBefore ? <HorizontalDivider /> : null}
                <DropdownMenuItem
                  enabled={!action.disabled}
                  elementColors={{ textColor: color, leadingIconColor: color }}
                  onClick={() => {
                    setExpanded(false);
                    action.onPress();
                  }}
                >
                  <DropdownMenuItem.Text>
                    <Text>{action.label}</Text>
                  </DropdownMenuItem.Text>
                  <DropdownMenuItem.LeadingIcon>
                    <Icon source={drawable(action.icon)} size={24} />
                  </DropdownMenuItem.LeadingIcon>
                </DropdownMenuItem>
              </Fragment>
            );
          })}
        </DropdownMenu.Items>
      </DropdownMenu>
    </Host>
  );
}

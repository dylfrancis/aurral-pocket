import { Host } from "@expo/ui";
import {
  DropdownMenu,
  DropdownMenuItem,
  HorizontalDivider,
  Icon,
  IconButton,
  Text,
} from "@expo/ui/jetpack-compose";
import { Fragment, useState } from "react";
import { useColors } from "@/hooks/use-colors";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { drawable } from "@/constants/icons";
import type { RowMenuProps } from "./row-menu";

// A clipped popup loses the status bar offset, so near the bottom of an
// edge-to-edge screen it detaches from its button.
const POPUP_PROPERTIES = { clippingEnabled: false };

/** A ⋮ button at the end of a row that opens Compose's dropdown menu. */
export function RowMenu({
  accessibilityLabel,
  actions,
  triggerColor,
}: RowMenuProps) {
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
          <IconButton onClick={() => setExpanded(true)}>
            <Icon
              source={drawable("more")}
              tint={triggerColor ?? colors.subtle}
              size={24}
              contentDescription={accessibilityLabel}
            />
          </IconButton>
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

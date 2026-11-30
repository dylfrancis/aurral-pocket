import { Host } from "@expo/ui";
import {
  DropdownMenu,
  DropdownMenuItem,
  HorizontalDivider,
  Icon,
  IconButton,
  Text,
} from "@expo/ui/jetpack-compose";
import { useState } from "react";
import {
  TRACK_MENU_ICONS,
  type TrackMenuAction,
  type TrackMenuProps,
} from "@/components/player/track-menu-types";
import { drawable } from "@/constants/icons";
import { useColors } from "@/hooks/use-colors";

// A clipped popup loses the status bar offset, so near the bottom of an
// edge-to-edge screen it detaches from its button.
const POPUP_PROPERTIES = { clippingEnabled: false };

export function TrackMenu({
  actions,
  onAction,
  pluginActions = [],
  trailingActions = [],
  triggerColor,
  compact = false,
  accessibilityLabel = "More actions",
}: TrackMenuProps) {
  const [expanded, setExpanded] = useState(false);
  const errorColor = useColors().error;

  const actionItem = (action: TrackMenuAction) => (
    <DropdownMenuItem
      key={action.id}
      enabled={!action.disabled}
      elementColors={
        action.destructive
          ? { textColor: errorColor, leadingIconColor: errorColor }
          : undefined
      }
      onClick={() => {
        setExpanded(false);
        onAction(action.id);
      }}
    >
      <DropdownMenuItem.Text>
        <Text>{action.title}</Text>
      </DropdownMenuItem.Text>
      <DropdownMenuItem.LeadingIcon>
        <Icon source={drawable(TRACK_MENU_ICONS[action.id])} size={24} />
      </DropdownMenuItem.LeadingIcon>
    </DropdownMenuItem>
  );

  return (
    <Host matchContents>
      <DropdownMenu
        expanded={expanded}
        onDismissRequest={() => setExpanded(false)}
        properties={POPUP_PROPERTIES}
      >
        <DropdownMenu.Trigger>
          <IconButton onClick={() => setExpanded(true)}>
            <Icon
              source={drawable("more")}
              tint={triggerColor}
              size={compact ? 22 : 26}
              contentDescription={accessibilityLabel}
            />
          </IconButton>
        </DropdownMenu.Trigger>
        <DropdownMenu.Items>
          {actions.map(actionItem)}
          {pluginActions.length > 0 && <HorizontalDivider />}
          {pluginActions.map((action) => (
            <DropdownMenuItem
              key={action.key}
              enabled={!action.running}
              onClick={() => {
                setExpanded(false);
                action.run();
              }}
            >
              <DropdownMenuItem.Text>
                <Text>{action.label}</Text>
              </DropdownMenuItem.Text>
              <DropdownMenuItem.LeadingIcon>
                <Icon source={drawable("plugin")} size={24} />
              </DropdownMenuItem.LeadingIcon>
            </DropdownMenuItem>
          ))}
          {pluginActions.length > 0 && trailingActions.length > 0 && (
            <HorizontalDivider />
          )}
          {trailingActions.map(actionItem)}
        </DropdownMenu.Items>
      </DropdownMenu>
    </Host>
  );
}

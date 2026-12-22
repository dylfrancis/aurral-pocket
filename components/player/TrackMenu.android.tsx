import {
  DropdownMenu,
  DropdownMenuItem,
  HorizontalDivider,
  Icon,
  IconButton,
  Text,
} from "@expo/ui/jetpack-compose";
import { useState } from "react";
import { SleepChoiceItems } from "@/components/player/SleepChoiceItems";
import {
  TRACK_MENU_ICONS,
  type TrackMenuAction,
  type TrackMenuProps,
} from "@/components/player/track-menu-types";
import { ThemedHost } from "@/components/ui/ThemedHost";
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
  sleepChoices,
  triggerColor,
}: TrackMenuProps) {
  const [expanded, setExpanded] = useState(false);
  // Compose's menu has no submenus, so its items make way for the times.
  const [choosingSleep, setChoosingSleep] = useState(false);
  const errorColor = useColors().error;
  const trackItemCount =
    actions.length + pluginActions.length + trailingActions.length;
  const close = () => {
    setExpanded(false);
    setChoosingSleep(false);
  };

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
        close();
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
    <ThemedHost matchContents>
      <DropdownMenu
        expanded={expanded}
        onDismissRequest={close}
        properties={POPUP_PROPERTIES}
      >
        <DropdownMenu.Trigger>
          <IconButton onClick={() => setExpanded(true)}>
            <Icon
              source={drawable("more")}
              tint={triggerColor}
              size={26}
              contentDescription="More actions"
            />
          </IconButton>
        </DropdownMenu.Trigger>
        <DropdownMenu.Items>
          {choosingSleep && sleepChoices ? (
            <SleepChoiceItems
              choices={sleepChoices}
              android={{
                title: "Sleep Timer",
                onBack: () => setChoosingSleep(false),
                onPick: close,
              }}
            />
          ) : (
            <>
              {actions.map(actionItem)}
              {pluginActions.length > 0 && <HorizontalDivider />}
              {pluginActions.map((action) => (
                <DropdownMenuItem
                  key={action.key}
                  enabled={!action.running}
                  onClick={() => {
                    close();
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
              {sleepChoices && trackItemCount > 0 && <HorizontalDivider />}
              {sleepChoices && (
                <DropdownMenuItem onClick={() => setChoosingSleep(true)}>
                  <DropdownMenuItem.Text>
                    <Text>Sleep Timer</Text>
                  </DropdownMenuItem.Text>
                  <DropdownMenuItem.LeadingIcon>
                    <Icon source={drawable("sleep")} size={24} />
                  </DropdownMenuItem.LeadingIcon>
                  <DropdownMenuItem.TrailingIcon>
                    <Icon source={drawable("chevronForward")} size={24} />
                  </DropdownMenuItem.TrailingIcon>
                </DropdownMenuItem>
              )}
            </>
          )}
        </DropdownMenu.Items>
      </DropdownMenu>
    </ThemedHost>
  );
}

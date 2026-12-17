import {
  DropdownMenu,
  DropdownMenuItem,
  HorizontalDivider,
  Icon,
  IconButton,
  Text,
} from "@expo/ui/jetpack-compose";
import { Fragment, useState } from "react";
import { Pressable, StyleSheet } from "react-native";
import { AppIcon } from "@/components/ui/AppIcon";
import { ThemedHost } from "@/components/ui/ThemedHost";
import { useColors } from "@/hooks/use-colors";
import { drawable } from "@/constants/icons";
import type { RowMenuProps } from "./row-menu";

// A clipped popup loses the status bar offset, so near the bottom of an
// edge-to-edge screen it detaches from its button.
const POPUP_PROPERTIES = { clippingEnabled: false };

/** Material's icon button: a 24dp icon in its 48dp touch target. */
const TRIGGER_SIZE = 48;
const GLYPH_SIZE = 24;

/** A ⋮ button at the end of a row that opens Compose's dropdown menu. */
export function RowMenu({
  accessibilityLabel,
  actions,
  triggerColor,
  ready = true,
  onPressBeforeReady,
}: RowMenuProps) {
  const colors = useColors();
  const [expanded, setExpanded] = useState(false);
  const color = triggerColor ?? colors.subtle;

  if (!ready) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        // The menu mounts already open.
        onPress={() => {
          setExpanded(true);
          onPressBeforeReady?.();
        }}
        style={styles.trigger}
      >
        <AppIcon name="more" size={GLYPH_SIZE} color={color} />
      </Pressable>
    );
  }
  return (
    <ThemedHost matchContents>
      <DropdownMenu
        expanded={expanded}
        onDismissRequest={() => setExpanded(false)}
        properties={POPUP_PROPERTIES}
      >
        <DropdownMenu.Trigger>
          <IconButton onClick={() => setExpanded(true)}>
            <Icon
              source={drawable("more")}
              tint={color}
              size={GLYPH_SIZE}
              contentDescription={accessibilityLabel}
            />
          </IconButton>
        </DropdownMenu.Trigger>
        <DropdownMenu.Items>
          {actions.map((action) => {
            const itemColor = action.destructive ? colors.error : colors.text;
            return (
              <Fragment key={action.key}>
                {action.separatorBefore ? <HorizontalDivider /> : null}
                <DropdownMenuItem
                  enabled={!action.disabled}
                  elementColors={{
                    textColor: itemColor,
                    leadingIconColor: itemColor,
                  }}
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
    </ThemedHost>
  );
}

const styles = StyleSheet.create({
  trigger: {
    width: TRIGGER_SIZE,
    height: TRIGGER_SIZE,
    alignItems: "center",
    justifyContent: "center",
  },
});

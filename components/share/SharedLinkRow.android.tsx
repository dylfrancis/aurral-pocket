import { Fragment, useCallback, useState } from "react";
import { ListItem, Text } from "@expo/ui";
import {
  DropdownMenu,
  DropdownMenuItem,
  HorizontalDivider,
  Icon,
  IconButton,
  Text as ComposeText,
} from "@expo/ui/jetpack-compose";
import { drawable } from "@/constants/icons";
import { useColors } from "@/hooks/use-colors";
import type { SharedLinkRowBuilder } from "./shared-link-row";

// A clipped popup loses the status bar offset, so near the bottom of an
// edge-to-edge screen it detaches from its button.
const POPUP_PROPERTIES = { clippingEnabled: false };

/**
 * A tap on the row or its ⋮ opens Compose's dropdown. It stays a `ListItem`,
 * since the section styles rows only by that type.
 */
export function useSharedLinkRow(): SharedLinkRowBuilder {
  const colors = useColors();
  const [openKey, setOpenKey] = useState<string | null>(null);
  return useCallback(
    ({ key, title, subtitle, actions, disabled }) => (
      <ListItem
        key={key}
        onPress={disabled ? undefined : () => setOpenKey(key)}
        supportingText={
          <Text
            numberOfLines={2}
            textStyle={{ fontSize: 13, color: colors.subtle }}
          >
            {subtitle}
          </Text>
        }
        trailing={
          <DropdownMenu
            expanded={openKey === key}
            onDismissRequest={() => setOpenKey(null)}
            properties={POPUP_PROPERTIES}
          >
            <DropdownMenu.Trigger>
              <IconButton enabled={!disabled} onClick={() => setOpenKey(key)}>
                <Icon
                  source={drawable("more")}
                  tint={disabled ? colors.tertiary : colors.subtle}
                  size={24}
                  contentDescription={`${title} actions`}
                />
              </IconButton>
            </DropdownMenu.Trigger>
            <DropdownMenu.Items>
              {actions.map((action) => {
                const itemColor = action.destructive
                  ? colors.error
                  : colors.text;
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
                        setOpenKey(null);
                        action.onPress();
                      }}
                    >
                      <DropdownMenuItem.Text>
                        <ComposeText>{action.label}</ComposeText>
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
        }
      >
        <Text
          numberOfLines={1}
          textStyle={{ color: disabled ? colors.tertiary : colors.text }}
        >
          {title}
        </Text>
      </ListItem>
    ),
    [colors, openKey],
  );
}

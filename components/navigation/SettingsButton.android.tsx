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
  clip,
  combinedClickable,
  semantics,
  Shapes,
  size,
} from "@expo/ui/jetpack-compose/modifiers";
import * as Haptics from "expo-haptics";
import { useState } from "react";
import type { SettingsButtonProps } from "@/components/navigation/settings-button";
import { drawable } from "@/constants/icons";
import { useColors } from "@/hooks/use-colors";
import { accountSubtitle, accountName } from "@/lib/accounts";

/** Material's icon button: a 24dp icon in its 48dp touch target. */
const BUTTON_SIZE = 48;
const GLYPH_SIZE = 24;

/**
 * The person button. A long press opens the accounts in Compose's menu. The
 * toolbar draws it, so the menu follows the phone's light or dark choice, not
 * the app's, and its text keeps the menu's own color.
 */
export function SettingsButton({
  accounts,
  activeId,
  onPress,
  onSwitch,
  onAdd,
}: SettingsButtonProps) {
  const colors = useColors();
  const [expanded, setExpanded] = useState(false);
  const choose = (run: () => void) => () => {
    setExpanded(false);
    run();
  };

  return (
    <DropdownMenu
      expanded={expanded}
      onDismissRequest={() => setExpanded(false)}
    >
      <DropdownMenu.Trigger>
        <Box
          contentAlignment="center"
          modifiers={[
            size(BUTTON_SIZE, BUTTON_SIZE),
            clip(Shapes.Circle),
            combinedClickable({
              onClick: onPress,
              onLongClick: () => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                setExpanded(true);
              },
            }),
            semantics({ contentDescription: "Settings" }),
          ]}
        >
          <Icon
            source={drawable("account")}
            size={GLYPH_SIZE}
            tint={colors.text}
          />
        </Box>
      </DropdownMenu.Trigger>
      <DropdownMenu.Items>
        {accounts.map((account) => (
          <DropdownMenuItem
            key={account.id}
            onClick={choose(() => onSwitch(account.id))}
          >
            <DropdownMenuItem.Text>
              <Column>
                <Text>{accountName(account)}</Text>
                <Text style={{ fontSize: 12 }}>{accountSubtitle(account)}</Text>
              </Column>
            </DropdownMenuItem.Text>
            {account.id === activeId ? (
              <DropdownMenuItem.TrailingIcon>
                <Icon
                  source={drawable("check")}
                  size={GLYPH_SIZE}
                  tint={colors.brand}
                />
              </DropdownMenuItem.TrailingIcon>
            ) : null}
          </DropdownMenuItem>
        ))}
        <HorizontalDivider />
        <DropdownMenuItem onClick={choose(onAdd)}>
          <DropdownMenuItem.Text>
            <Text>Add Account</Text>
          </DropdownMenuItem.Text>
          <DropdownMenuItem.TrailingIcon>
            <Icon source={drawable("add")} size={GLYPH_SIZE} />
          </DropdownMenuItem.TrailingIcon>
        </DropdownMenuItem>
      </DropdownMenu.Items>
    </DropdownMenu>
  );
}

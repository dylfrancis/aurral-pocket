import { Stack } from "expo-router";
import type { ComponentProps } from "react";
import type { HeaderBarButtonItemWithMenu } from "react-native-screens";
import type { SettingsButtonProps } from "@/components/navigation/settings-button";
import { SettingsButton } from "@/components/navigation/SettingsButton";
import { nativeIcon, sfSymbol } from "@/constants/icons";
import { IS_IOS } from "@/constants/platform";
import { useAuth } from "@/contexts/auth-context";
import { useSwitchAccount } from "@/hooks/auth/use-switch-account";
import { useIsFirstScreen } from "@/hooks/use-is-first-screen";
import { useOpenSettings } from "@/hooks/use-open-settings";
import { accountSubtitle, accountName, useAccounts } from "@/lib/accounts";

/**
 * The person button that opens Settings, on the left of each tab's first
 * screen: a native search button always takes the far right. A screen pushed
 * above another keeps its back button there instead. Holding it lists the
 * accounts to switch to.
 */
export function SettingsToolbar() {
  const openSettings = useOpenSettings();
  const isFirstScreen = useIsFirstScreen();
  const { addAccount } = useAuth();
  const switchAccount = useSwitchAccount();
  const { accounts, activeId } = useAccounts();

  if (!isFirstScreen) return null;
  const button: SettingsButtonProps = {
    accounts,
    activeId,
    onPress: openSettings,
    onSwitch: switchAccount,
    onAdd: () => void addAccount(),
  };
  return (
    <Stack.Toolbar placement="left">
      {IS_IOS ? (
        <Stack.Toolbar.Button
          icon={nativeIcon("account")}
          accessibilityLabel="Settings"
          accessibilityHint="Hold to switch accounts."
          onPress={openSettings}
          {...holdMenu(button)}
        >
          Settings
        </Stack.Toolbar.Button>
      ) : (
        <SettingsButton {...button} />
      )}
    </Stack.Toolbar>
  );
}

/**
 * UIKit opens a bar button's menu on a long press when the button has an
 * action of its own. expo-router hands the menu on to react-native-screens,
 * patched to take one on a button, but its types don't know of it.
 */
function holdMenu({
  accounts,
  activeId,
  onSwitch,
  onAdd,
}: SettingsButtonProps): ComponentProps<typeof Stack.Toolbar.Button> {
  const menu: HeaderBarButtonItemWithMenu["menu"] = {
    items: [
      {
        type: "submenu",
        title: "",
        displayInline: true,
        items: accounts.map((account) => ({
          type: "action",
          title: accountName(account),
          subtitle: accountSubtitle(account),
          state: account.id === activeId ? "on" : "off",
          onPress: () => onSwitch(account.id),
        })),
      },
      {
        type: "action",
        title: "Add Account",
        icon: { type: "sfSymbol", name: sfSymbol("add") },
        onPress: onAdd,
      },
    ],
  };
  return { menu } as ComponentProps<typeof Stack.Toolbar.Button>;
}

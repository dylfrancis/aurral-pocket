const mockSwitchAccount = jest.fn();
const mockAddAccount = jest.fn();
jest.mock("@/contexts/auth-context", () => ({
  useAuth: () => ({
    switchAccount: mockSwitchAccount,
    addAccount: mockAddAccount,
  }),
}));

// Metro bundles react-native-screens from its source, which is what the patch
// changes. Jest would load the compiled copy.
jest.mock("react-native-screens", () =>
  jest.requireActual("react-native-screens/src"),
);

import AsyncStorage from "@react-native-async-storage/async-storage";
import { act } from "@testing-library/react-native";
import { Stack } from "expo-router";
import { renderRouter, screen } from "expo-router/testing-library";
import { SettingsToolbar } from "@/components/navigation/SettingsToolbar";
import { IS_IOS } from "@/constants/platform";
import { loadAccounts } from "@/lib/accounts";

const account = (id: string, username: string, serverUrl: string) => ({
  id,
  serverId: id,
  serverUrl,
  node: null,
  userId: 1,
  username,
  signedIn: true,
});

// Android's button is a Compose view, which Jest can't press.
(IS_IOS ? it : it.skip)(
  "opens Settings on a tap and lists the accounts to switch to on a hold",
  async () => {
    await AsyncStorage.setItem(
      "accounts",
      JSON.stringify({
        activeId: "1",
        accounts: [
          account("1", "ada", "https://home.example"),
          account("2", "bob", "https://friend.example"),
        ],
      }),
    );
    await loadAccounts();
    await renderRouter({
      _layout: () => <Stack />,
      index: () => <SettingsToolbar />,
      settings: () => null,
    });

    const [header] = screen.root!.queryAll(
      (node) => !!node.props.headerLeftBarButtonItems,
    );
    const [button] = header.props.headerLeftBarButtonItems;
    const [{ items }, add] = button.menu.items;
    expect(
      items.map(({ title, subtitle, state }: Record<string, string>) => [
        title,
        subtitle,
        state,
      ]),
    ).toEqual([
      ["ada", "home.example", "on"],
      ["bob", "friend.example", "off"],
    ]);

    // As UIKit reports a pick, by the id react-native-screens gave it.
    const pick = (menuId: string) =>
      header.props.onPressHeaderBarButtonMenuItem({ nativeEvent: { menuId } });
    pick(items[1].menuId);
    expect(mockSwitchAccount).toHaveBeenCalledWith("2");
    pick(add.menuId);
    expect(mockAddAccount).toHaveBeenCalled();

    await act(async () =>
      header.props.onPressHeaderBarButtonItem({
        nativeEvent: { buttonId: button.buttonId },
      }),
    );
    expect(screen).toHavePathname("/settings");
  },
);

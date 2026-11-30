// The items of a screen's native toolbar menus, for a screen rendered with
// expo-router's renderRouter, where the header renders no text a query could
// find.
import { act, screen } from "@testing-library/react-native";
import { IS_IOS } from "@/constants/platform";
import { showsMenuCheck } from "./menu-action";

export type HeaderMenuItem = {
  title: string;
  isOn: boolean;
  press: () => void;
};

type IosMenuItem = {
  title: string;
  state?: "on" | "off";
  menuId: string;
  items?: IosMenuItem[];
};

type IosBarButtonItem = { menu?: { items?: IosMenuItem[] } };

const flattenMenu = (items: IosMenuItem[] = []): IosMenuItem[] =>
  items.flatMap((item) => (item.items ? flattenMenu(item.items) : [item]));

/**
 * Every item in the header's menus. iOS hands the menus to the native header
 * as data, and Android renders them as Compose views. press() is what a real
 * tap on the item fires on each.
 */
export function headerMenuItems(): HeaderMenuItem[] {
  if (!IS_IOS) {
    return screen.container
      .queryAll((node) => !!node.props.onItemPressed)
      .map((item) => ({
        title: item.queryAll((node) => typeof node.props.text === "string")[0]
          .props.text,
        // Compose highlights the chosen item and shows its checkmark from this.
        isOn: showsMenuCheck(item),
        press: () => item.props.onItemPressed({ nativeEvent: {} }),
      }));
  }
  return screen.container
    .queryAll((node) => node.type === "RNSScreenStackHeaderConfig")
    .flatMap((header) =>
      (
        (header.props.headerRightBarButtonItems ?? []) as IosBarButtonItem[]
      ).flatMap((barItem) =>
        flattenMenu(barItem.menu?.items).map((item) => ({
          title: item.title,
          isOn: item.state === "on",
          press: () =>
            header.props.onPressHeaderBarButtonMenuItem({
              nativeEvent: { menuId: item.menuId },
            }),
        })),
      ),
    );
}

/** Taps the header menu item titled `title`. */
export async function pressHeaderMenuItem(title: string) {
  const item = headerMenuItems().find((entry) => entry.title === title);
  if (!item) throw new Error(`No header menu item titled "${title}"`);
  await act(async () => item.press());
}

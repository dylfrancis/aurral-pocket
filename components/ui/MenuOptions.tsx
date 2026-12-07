import { Stack } from "expo-router";
import { nativeIcon, type IconKey } from "@/constants/icons";
import { IS_IOS } from "@/constants/platform";

type NativeIcon = ReturnType<typeof nativeIcon>;

/**
 * A menu item's on state, with the `icon` it shows on this platform. Android
 * draws a checked item in Material You's colors, not the brand's, so there a ✓
 * takes the icon's place while it's on.
 */
export function checkableMenuItem(
  isOn: boolean,
  icon?: NativeIcon,
): { isOn?: boolean; icon?: NativeIcon } {
  return IS_IOS ? { isOn, icon } : { icon: isOn ? nativeIcon("check") : icon };
}

export type MenuOption<K extends string> = {
  key: K;
  label: string;
  disabled?: boolean;
  icon?: IconKey;
};

/** The icon on a screen's filter menu. */
export const FILTER_MENU_ICON = nativeIcon("filter");

/**
 * One checkable action per option, with the selected one on. Plain functions,
 * not components, so the toolbar sees the actions as direct children of a Menu.
 */
export function menuOptionActions<K extends string>(
  options: readonly MenuOption<K>[],
  selected: K,
  onSelect: (key: K) => void,
) {
  return options.map((option) => (
    <Stack.Toolbar.MenuAction
      key={option.key}
      {...checkableMenuItem(
        selected === option.key,
        option.icon && nativeIcon(option.icon),
      )}
      disabled={option.disabled}
      onPress={() => onSelect(option.key)}
    >
      {option.label}
    </Stack.Toolbar.MenuAction>
  ));
}

/** The same actions as an inline menu section headed `title`. */
export function menuOptionSection<K extends string>(
  title: string,
  options: readonly MenuOption<K>[],
  selected: K,
  onSelect: (key: K) => void,
) {
  return (
    <Stack.Toolbar.Menu inline title={title}>
      {menuOptionActions(options, selected, onSelect)}
    </Stack.Toolbar.Menu>
  );
}

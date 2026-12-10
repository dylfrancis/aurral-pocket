import { Stack } from "expo-router";
import type { CloseThen } from "@/components/ui/AppSheet";
import { SheetAction } from "@/components/ui/SheetAction";
import { nativeIcon } from "@/constants/icons";
import type { PluginMenuItem } from "@/hooks/plugins/use-plugin-actions";

/**
 * Plugin actions as their own section of a toolbar menu. A plain function, not
 * a component, so the toolbar sees the section as a direct child of its Menu.
 */
export function pluginMenuSection(items: PluginMenuItem[]) {
  if (items.length === 0) return null;
  return (
    <Stack.Toolbar.Menu inline>
      {items.map((item) => (
        <Stack.Toolbar.MenuAction
          key={item.key}
          icon={nativeIcon("plugin")}
          disabled={item.running}
          onPress={item.run}
        >
          {item.label}
        </Stack.Toolbar.MenuAction>
      ))}
    </Stack.Toolbar.Menu>
  );
}

/** Plugin actions as an actions sheet's rows, each run once it has gone. */
export function PluginSheetActions({
  items,
  closeThen,
}: {
  items: PluginMenuItem[];
  closeThen: CloseThen;
}) {
  return (
    <>
      {items.map((item) => (
        <SheetAction
          key={item.key}
          icon="plugin"
          label={item.label}
          disabled={item.running}
          onPress={closeThen(item.run)}
        />
      ))}
    </>
  );
}

import { Host } from "@expo/ui";
import { Button, Divider, Image, Menu } from "@expo/ui/swift-ui";
import {
  accessibilityLabel as accessibilityLabelModifier,
  contentShape,
  disabled,
  frame,
  shapes,
} from "@expo/ui/swift-ui/modifiers";
import {
  TRACK_MENU_ICONS,
  type TrackMenuAction,
  type TrackMenuActionId,
  type TrackMenuProps,
} from "@/components/player/track-menu-types";
import { sfSymbol } from "@/constants/icons";

export function TrackMenu({
  actions,
  onAction,
  pluginActions = [],
  trailingActions = [],
  triggerColor,
  compact = false,
  accessibilityLabel = "More actions",
}: TrackMenuProps) {
  return (
    // Without this, a Host in a row under the translucent header applies the
    // screen's safe area and draws its trigger below the row.
    <Host matchContents ignoreSafeArea="all">
      <Menu
        label={
          <Image
            systemName={sfSymbol("more")}
            size={compact ? 17 : 22}
            color={triggerColor}
            modifiers={[
              // A full-size target, including the glyph's empty space.
              frame({ width: 44, height: 44 }),
              contentShape(shapes.rectangle()),
              accessibilityLabelModifier(accessibilityLabel),
            ]}
          />
        }
      >
        {actions.map((action) => actionButton(action, onAction))}
        {pluginActions.length > 0 && <Divider />}
        {pluginActions.map((action) => (
          <Button
            key={action.key}
            label={action.label}
            systemImage={sfSymbol("plugin")}
            modifiers={action.running ? [disabled(true)] : undefined}
            onPress={action.run}
          />
        ))}
        {pluginActions.length > 0 && trailingActions.length > 0 && <Divider />}
        {trailingActions.map((action) => actionButton(action, onAction))}
      </Menu>
    </Host>
  );
}

function actionButton(
  action: TrackMenuAction,
  onAction: (id: TrackMenuActionId) => void,
) {
  return (
    <Button
      key={action.id}
      label={action.title}
      systemImage={sfSymbol(TRACK_MENU_ICONS[action.id])}
      role={action.destructive ? "destructive" : undefined}
      modifiers={action.disabled ? [disabled(true)] : undefined}
      onPress={() => onAction(action.id)}
    />
  );
}

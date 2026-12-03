import type { IconKey } from "@/constants/icons";

export type RowMenuAction = {
  key: string;
  label: string;
  icon: IconKey;
  destructive?: boolean;
  disabled?: boolean;
  /** A divider above it, setting it apart. */
  separatorBefore?: boolean;
  onPress: () => void;
};

export type RowMenuProps = {
  /** What VoiceOver and TalkBack read for the ⋯ button. */
  accessibilityLabel: string;
  actions: readonly RowMenuAction[];
  /** Defaults to the theme's subtle gray. */
  triggerColor?: string;
  /**
   * False draws only the button, the same size, with no native menu behind
   * it. Each menu mounts a SwiftUI or Compose view of its own, so a long list
   * holds them back for rows that are only passing by. Defaults to true.
   */
  ready?: boolean;
  /**
   * A press on the button while it isn't `ready`, to mount the menu at once.
   * Android then opens it; on iOS the next press does.
   */
  onPressBeforeReady?: () => void;
};

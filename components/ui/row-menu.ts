export type RowMenuAction = {
  key: string;
  label: string;
  /** An SF Symbol name, on iOS. */
  systemImage: string;
  /** A Material Symbol, on Android. */
  icon: number;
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
};

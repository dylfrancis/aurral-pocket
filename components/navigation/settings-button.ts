import type { SavedAccount } from "@/lib/accounts";

export type SettingsButtonProps = {
  accounts: readonly SavedAccount[];
  activeId: string;
  onPress: () => void;
  onSwitch: (id: string) => void;
  onAdd: () => void;
};

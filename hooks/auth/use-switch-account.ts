import * as Haptics from "expo-haptics";
import { useAuth } from "@/contexts/auth-context";
import { useAccounts } from "@/lib/accounts";

/** Opens the account picked from a list. Picking the open one does nothing. */
export function useSwitchAccount() {
  const { switchAccount } = useAuth();
  const { activeId } = useAccounts();

  return (id: string) => {
    if (id === activeId) return;
    Haptics.selectionAsync();
    void switchAccount(id);
  };
}

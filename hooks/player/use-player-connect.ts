import { useEffect } from "react";
import { useAccounts } from "@/lib/accounts";
import { useAuth } from "@/contexts/auth-context";
import { startPlayerConnect } from "@/lib/player/player-connect";

/**
 * Joins the signed-in account's open Aurral players, for remote playback. A
 * switch of account leaves them and joins the next account's.
 */
export function usePlayerConnect() {
  const userId = useAuth().user?.id;
  const { activeId } = useAccounts();

  useEffect(
    () => (userId === undefined ? undefined : startPlayerConnect()),
    [userId, activeId],
  );
}

import { useEffect } from "react";
import { useAuth } from "@/contexts/auth-context";
import { onForeground } from "@/lib/foreground";
import { syncTheme } from "@/lib/theme/sync";

/**
 * Picks up a theme changed on the web, as the session starts and each time the
 * app comes back. It also sends what was chosen while Aurral was out of reach.
 */
export function useThemeFollowsAccount(): void {
  const { token, user } = useAuth();
  const userId = user?.id;

  useEffect(() => {
    if (!token || userId === undefined) return;
    void syncTheme();
    return onForeground(() => void syncTheme());
  }, [token, userId]);
}

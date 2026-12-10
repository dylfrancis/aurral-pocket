import { useEffect } from "react";
import { notifyError } from "@/lib/feedback";
import { onCastFailed } from "@/lib/player/player";

/**
 * Says so when a Cast device stays silent, usually because it can't reach
 * Aurral itself. Android shows only the title.
 */
export function useCastFailureToast() {
  useEffect(
    () =>
      onCastFailed((device) =>
        notifyError(
          `${device} couldn't play from your server`,
          "Cast devices connect to Aurral themselves, without custom headers or a VPN.",
        ),
      ),
    [],
  );
}

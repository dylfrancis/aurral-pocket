import { useEffect } from "react";
import * as Burnt from "burnt";
import { onCastFailed } from "@/lib/player/player";

/**
 * Says so when a Cast device stays silent, usually because it can't reach
 * Aurral itself. Android shows only the title.
 */
export function useCastFailureToast() {
  useEffect(
    () =>
      onCastFailed((device) => {
        Burnt.toast({
          title: `${device} couldn't play from your server`,
          message:
            "Cast devices connect to Aurral themselves, without custom headers or a VPN.",
          preset: "error",
        });
      }),
    [],
  );
}

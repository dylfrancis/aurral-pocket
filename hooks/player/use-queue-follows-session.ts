import { useEffect } from "react";
import { useAuth } from "@/contexts/auth-context";
import { getMe } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/client";
import { onPrefetchRefused, resumePrefetch } from "@/lib/offline/audio-cache";
import { onPlaybackFailed, refreshQueueUrls } from "@/lib/player/player";

/**
 * Keeps queued tracks playable when the session changes under them, as when a
 * restored backup drops every session on the server.
 */
export function useQueueFollowsSession() {
  const { token } = useAuth();

  useEffect(() => {
    refreshQueueUrls().catch(() => {});
    // Fetching ahead builds fresh URLs from the new token.
    if (token) resumePrefetch();
  }, [token]);

  // A refused fetch means the session may be gone. Asking the server starts
  // the usual re-auth when it is; when it isn't, or the check itself fails,
  // fetching goes on, and another refusal asks again.
  useEffect(
    () =>
      onPrefetchRefused(() => {
        getMe()
          .then(() => resumePrefetch())
          .catch((error: unknown) => {
            if (!(error instanceof ApiError && error.status === 401)) {
              resumePrefetch();
            }
          });
      }),
    [],
  );

  // The engine can't tell a lost session from any other stream failure, and
  // while someone is only listening nothing else calls the server. A dead
  // session answers this with a 401, which starts the usual re-auth.
  useEffect(
    () =>
      onPlaybackFailed(() => {
        getMe().catch(() => {});
      }),
    [],
  );
}

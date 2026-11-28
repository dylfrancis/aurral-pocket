import type { ErrorBoundaryProps } from "expo-router";
import { useQueryErrorResetBoundary } from "@tanstack/react-query";
import { ScreenCenter } from "@/components/ui/ScreenCenter";
import { EmptyState } from "@/components/library/EmptyState";
import { ApiError } from "@/lib/api/client";
import { useWhenBackOnTailnet } from "@/lib/tailscale";

/**
 * Re-exported as `ErrorBoundary` from each feed route so a failed load is
 * contained to the tab the user is on, rather than blanking the whole stack.
 */
export function ActivityErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const { reset } = useQueryErrorResetBoundary();
  const tryAgain = () => {
    reset();
    retry();
  };
  // A load that failed off the tailnet tries again once the phone is back.
  useWhenBackOnTailnet(
    tryAgain,
    error instanceof ApiError && error.isNetworkError,
  );
  return (
    <ScreenCenter>
      <EmptyState
        icon="cloud-offline-outline"
        message="Failed to load activity"
        actionLabel="Try Again"
        onAction={tryAgain}
      />
    </ScreenCenter>
  );
}

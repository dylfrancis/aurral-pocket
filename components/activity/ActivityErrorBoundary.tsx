import type { ErrorBoundaryProps } from "expo-router";
import { useQueryErrorResetBoundary } from "@tanstack/react-query";
import { ScreenCenter } from "@/components/ui/ScreenCenter";
import { EmptyState } from "@/components/library/EmptyState";

/**
 * Re-exported as `ErrorBoundary` from each feed route so a crash is contained
 * to the tab the user is on, rather than blanking the whole stack. A failed
 * load shows in the list instead.
 */
export function ActivityErrorBoundary({ retry }: ErrorBoundaryProps) {
  const { reset } = useQueryErrorResetBoundary();
  const tryAgain = () => {
    reset();
    retry();
  };
  return (
    <ScreenCenter>
      <EmptyState
        icon="offline"
        message="Failed to load activity"
        actionLabel="Try Again"
        onAction={tryAgain}
      />
    </ScreenCenter>
  );
}

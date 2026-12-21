import { useCallback } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityErrorBoundary } from "@/components/activity/ActivityErrorBoundary";
import { ActivityList } from "@/components/activity/ActivityList";
import { ACTIVITY_VIEWS, type ActivityView } from "@/lib/activity-views";

/**
 * Activity as a page: from a downloading album, or Library's row while it's out
 * of the tab bar. Its views switch in place, so the push and the way back keep
 * their animation, and a list per view keeps each view's filters.
 */
export default function ActivityPageScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ view?: string }>();
  const view =
    ACTIVITY_VIEWS.find((entry) => entry.id === params.view)?.id ?? "queue";
  const switchView = useCallback(
    (next: ActivityView) => router.setParams({ view: next }),
    [router],
  );

  return <ActivityList key={view} view={view} onSwitchView={switchView} />;
}

export { ActivityErrorBoundary as ErrorBoundary };

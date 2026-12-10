import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getArtistMonitoring,
  getMonitoringDefaults,
  setArtistMonitoring,
} from "@/lib/api/library";
import { notifyDone, notifyError } from "@/lib/feedback";
import { describeMonitoringPlan } from "@/lib/monitoring-rules";
import { libraryKeys } from "@/lib/query-keys";
import type {
  ArtistMonitoring,
  ArtistMonitoringChange,
  ArtistMonitoringState,
} from "@/lib/types/monitoring";

export function useMonitoringDefaults() {
  return useQuery({
    queryKey: libraryKeys.monitoringDefaults(),
    queryFn: getMonitoringDefaults,
  });
}

/** Another device or the web can change it, so it's read on every visit. */
export function useArtistMonitoring(mbid: string | undefined) {
  return useQuery({
    queryKey: libraryKeys.artistMonitoring(mbid ?? ""),
    queryFn: () => getArtistMonitoring(mbid!),
    enabled: !!mbid,
    staleTime: 0,
  });
}

function nextState(
  previous: ArtistMonitoringState | undefined,
  change: ArtistMonitoringChange,
): ArtistMonitoringState | undefined {
  if (!previous) return previous;
  return {
    added: true,
    monitored: change.monitored,
    useDefault: change.useDefault ?? true,
    rules: change.rules ?? null,
    defaultRules: change.defaultRules ?? previous.defaultRules,
  };
}

/** Toasts what each change queued. */
export function useSetArtistMonitoring(mbid: string, artistName: string) {
  const queryClient = useQueryClient();
  const queryKey = libraryKeys.artistMonitoring(mbid);

  return useMutation({
    mutationFn: (monitoring: ArtistMonitoring) =>
      setArtistMonitoring(mbid, monitoring),
    onSuccess: (change) => {
      // The answer is the server's own reading, so it needs no refetch.
      queryClient.setQueryData<ArtistMonitoringState>(queryKey, (previous) =>
        nextState(previous, change),
      );
      notifyDone(
        // Short, so the iOS toast doesn't cut it off. The capsule shows which rules.
        change.monitored
          ? `Monitoring ${artistName}`
          : `Stopped monitoring ${artistName}`,
        change.monitored
          ? describeMonitoringPlan(change.monitoring, change.rules)
          : undefined,
      );
    },
    onError: (error) => {
      notifyError(`Couldn't change monitoring for ${artistName}`, error);
      void queryClient.invalidateQueries({ queryKey });
    },
  });
}

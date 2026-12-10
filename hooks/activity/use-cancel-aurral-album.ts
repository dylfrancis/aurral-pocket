import { useMutation, useQueryClient } from "@tanstack/react-query";
import { cancelAurralAlbum } from "@/lib/api/library";
import { notifyError } from "@/lib/feedback";
import { activityKeys, libraryKeys } from "@/lib/query-keys";

export function useCancelAurralAlbum() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (canonicalId: string) => cancelAurralAlbum(canonicalId),
    // The sheet closes either way, so only this says the stop failed.
    onError: () => notifyError("Couldn't stop the download"),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: activityKeys.feedAll() });
      void queryClient.invalidateQueries({
        queryKey: libraryKeys.downloadStatusesAll(),
      });
    },
  });
}

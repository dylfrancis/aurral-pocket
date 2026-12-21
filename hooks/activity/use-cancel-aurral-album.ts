import { useMutation, useQueryClient } from "@tanstack/react-query";
import { invalidateDownloadState } from "@/hooks/activity/download-state";
import { cancelAurralAlbum } from "@/lib/api/library";
import { confirmDestructive, notifyError } from "@/lib/feedback";

export function confirmStopAlbum(
  albumName: string | null,
  onConfirm: () => void,
) {
  confirmDestructive({
    title: albumName
      ? `Stop Downloading “${albumName}”?`
      : "Stop Downloading This Album?",
    confirm: "Stop",
    onConfirm,
  });
}

export function useCancelAurralAlbum() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (canonicalId: string) => cancelAurralAlbum(canonicalId),
    // The sheet closes either way, so only this says the stop failed.
    onError: () => notifyError("Couldn't stop the download"),
    onSettled: () => invalidateDownloadState(queryClient, { library: true }),
  });
}

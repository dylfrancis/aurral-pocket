import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { invalidateLibraryIndex } from "@/hooks/library/library-lists";
import { onSourceFailed } from "@/lib/player/player";
import { streamAnswer } from "@/lib/player/saved-queue";
import { libraryIdsOf } from "@/lib/player/track-item";

/**
 * Rereads the Library when a song from it fails and Aurral no longer has it
 * under that id, as after a rescan this phone didn't hear of. The song can
 * then be played from the fresh list.
 */
export function useGoneSongsRefreshLibrary() {
  const queryClient = useQueryClient();
  useEffect(() => {
    const asking = new AbortController();
    const unsubscribe = onSourceFailed((failed) => {
      if (!libraryIdsOf(failed.streamPath)) return;
      void streamAnswer(failed.url, asking.signal).then((answer) => {
        if (answer === "gone") void invalidateLibraryIndex(queryClient);
      });
    });
    return () => {
      asking.abort();
      unsubscribe();
    };
  }, [queryClient]);
}

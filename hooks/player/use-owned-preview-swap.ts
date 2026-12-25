import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { getOwnedTrack, type OwnedTrackLookup } from "@/lib/api/library";
import { useIsOffline } from "@/lib/offline/network";
import { playOwnedCopy, useCurrentTrack } from "@/lib/player/player";
import { queueEntryId } from "@/lib/player/track-item";
import { libraryKeys } from "@/lib/query-keys";

/**
 * Moves the current preview to the Library's own file once its song is added.
 * Later songs need nothing: Aurral streams a preview from that file itself.
 */
export function useOwnedPreviewSwap() {
  const current = useCurrentTrack();
  const offline = useIsOffline();
  const preview = current?.isPreview ? current : null;
  const entryId = preview && queueEntryId(preview);
  const lookup = useMemo<OwnedTrackLookup | null>(
    () =>
      preview && {
        artistName: preview.artist,
        trackName: preview.title,
        albumName: preview.album,
        albumMbid: preview.albumMbid,
        artistMbid: preview.artistMbid,
        trackMbid: preview.trackMbid,
        durationMs: preview.duration * 1000,
      },
    [preview],
  );
  const { data: owned } = useQuery({
    queryKey: libraryKeys.ownedTrack(lookup),
    queryFn: () => getOwnedTrack(lookup!),
    enabled: !!lookup && !offline,
  });

  useEffect(() => {
    if (entryId && owned) void playOwnedCopy(entryId, owned).catch(() => {});
  }, [entryId, owned]);
}

import { useWindowDimensions } from "react-native";
import {
  ActionsSheet,
  ActionsSheetHeader,
  HEADER_ART_SIZE,
  SheetLoading,
  SheetNote,
} from "@/components/actions/ActionsSheet";
import { ActivityAlbumTracks } from "@/components/activity/ActivityAlbumTracks";
import { CoverArtImage } from "@/components/library/CoverArtImage";
import { AppSheetScrollView, type Sheet } from "@/components/ui/AppSheet";
import { SheetAction } from "@/components/ui/SheetAction";
import type { AlbumSongsStatus } from "@/hooks/library/use-album-download";
import {
  confirmStopAlbum,
  useCancelAurralAlbum,
} from "@/hooks/activity/use-cancel-aurral-album";
import { albumDownloadLabel, type AlbumDownload } from "@/lib/album-download";

/** Leaves the actions in sight under a long album's songs. */
const SONGS_MAX_SCREEN_SHARE = 0.4;

type AlbumDownloadSheetProps = {
  sheet: Sheet;
  album: { title: string; mbid: string; coverUrl?: string | null };
  /** Null once nothing is on its way, which can happen while the sheet is up. */
  download: AlbumDownload | null;
  /** Every song the page lists has a file. */
  complete: boolean;
  songsStatus: AlbumSongsStatus;
  /** Absent when Aurral wouldn't let this account stop it. */
  stoppableAlbumId?: string;
  onShowActivity: () => void;
};

/** An album's songs on their way to the server, opened from its page's chip. */
export function AlbumDownloadSheet({
  sheet,
  album,
  download,
  complete,
  songsStatus,
  stoppableAlbumId,
  onShowActivity,
}: AlbumDownloadSheetProps) {
  const { height } = useWindowDimensions();
  const cancel = useCancelAurralAlbum();
  const canStop =
    !!stoppableAlbumId && !!download && download.stage !== "landing";

  return (
    <ActionsSheet sheet={sheet}>
      <ActionsSheetHeader
        art={
          <CoverArtImage
            type="album"
            mbid={album.mbid}
            coverUrl={album.coverUrl ?? undefined}
            size={HEADER_ART_SIZE}
            borderRadius={6}
          />
        }
        title={album.title}
        subtitle={
          download ? `On your server · ${albumDownloadLabel(download)}` : null
        }
      />
      {!download ? (
        <SheetNote>
          {complete
            ? "The whole album is in your Library."
            : "Nothing is on its way for this album now."}
        </SheetNote>
      ) : download.stage === "landing" ? (
        <SheetNote>
          The downloads have finished. The new songs play once Aurral has
          scanned them.
        </SheetNote>
      ) : download.songs.length > 0 ? (
        <AppSheetScrollView
          style={{ maxHeight: height * SONGS_MAX_SCREEN_SHARE }}
        >
          <ActivityAlbumTracks tracks={download.songs} />
        </AppSheetScrollView>
      ) : songsStatus === "loading" ? (
        <SheetLoading />
      ) : (
        <SheetNote>
          {songsStatus === "failed"
            ? "Couldn’t load its songs."
            : "Its songs are further down your server’s queue."}
        </SheetNote>
      )}
      <SheetAction
        icon="activity"
        label="Show in Activity"
        onPress={() => sheet.close(onShowActivity)}
      />
      {canStop ? (
        <SheetAction
          icon="stopDownload"
          label="Stop Download"
          destructive
          pending={cancel.isPending}
          onPress={() =>
            confirmStopAlbum(album.title, () =>
              cancel.mutate(stoppableAlbumId, {
                onSettled: () => sheet.close(),
              }),
            )
          }
        />
      ) : null}
    </ActionsSheet>
  );
}

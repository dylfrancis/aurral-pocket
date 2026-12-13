import { MutationObserver, QueryObserver } from "@tanstack/react-query";
import {
  favoritesQueryOptions,
  isFavoriteSong,
  toggleFavoriteOptions,
  type ToggleFavorite,
} from "@/hooks/library/use-library-favorites";
import { libraryTracksQueryOptions } from "@/hooks/library/use-library-tracks";
import { songFavorite } from "@/hooks/player/use-library-track-details";
import type { TrackFavorite } from "@/lib/api/library";
import { onSessionChanged } from "@/lib/headless-session";
import {
  onLockScreenFavoritePress,
  onTrackHere,
  setLockScreenFavorite,
  trackHere,
  type LockScreenFavorite,
} from "@/lib/player/player";
import { libraryIdsOf, queueEntryId } from "@/lib/player/track-item";
import { queryClient } from "@/lib/query-client";
import { libraryKeys } from "@/lib/query-keys";

type FavoriteReading = {
  favorite: TrackFavorite | null;
  /** The queue entry the engine draws it for. Null while it's hidden. */
  trackId: string | null;
  isFavorite: boolean;
  hasReadFavorites: boolean;
  hasPendingToggle: boolean;
};

/**
 * Keeps the iOS Lock Screen and Android media-control favorite in step with
 * the player's heart. Not a component: a car or Siri can wake the app with no
 * screen, and Android plays on after the app is swiped away. Returns stop.
 */
export function followLockScreenFavorite(): () => void {
  const favoritesQuery = new QueryObserver(queryClient, {
    ...favoritesQueryOptions(),
    enabled: false,
  });
  const albumQuery = new QueryObserver(queryClient, {
    ...libraryTracksQueryOptions(""),
    enabled: false,
  });
  const toggle = new MutationObserver(
    queryClient,
    toggleFavoriteOptions(queryClient),
  );
  let reading: FavoriteReading = {
    favorite: null,
    trackId: null,
    isFavorite: false,
    hasReadFavorites: false,
    hasPendingToggle: false,
  };
  let sentKey: string | null = null;

  /**
   * Reads the track's favorite and sends what changed. Setting the queries'
   * options each time moves them onto new entries after a sign-out clears the
   * cache.
   */
  function update(): void {
    const track = trackHere();
    // A radio track's favorite comes from its album.
    const ids =
      track && !track.favorite ? libraryIdsOf(track.streamPath) : null;
    albumQuery.setOptions({
      ...libraryTracksQueryOptions(ids?.libraryAlbumId ?? ""),
      enabled: !!ids,
    });
    const albumRead = albumQuery.getCurrentResult();
    const entry = ids
      ? albumRead.data?.find((row) => String(row.id) === ids.libraryTrackId)
      : undefined;
    const favorite = track?.favorite ?? songFavorite(entry);

    favoritesQuery.setOptions({
      ...favoritesQueryOptions(),
      enabled: favorite !== null,
    });
    const favoritesRead = favoritesQuery.getCurrentResult();
    const pendingToggle = pendingToggleOf(favorite);
    const isFavoriteOnServer =
      favorite !== null &&
      !!favoritesRead.data &&
      isFavoriteSong(favoritesRead.data, {
        favorite,
        trackMbid: track?.trackMbid ?? null,
      });
    // The engine draws it per queue entry, so each copy of a song gets it.
    const trackId = track && favorite ? queueEntryId(track) : null;
    reading = {
      favorite,
      trackId,
      isFavorite: pendingToggle ? pendingToggle.starred : isFavoriteOnServer,
      hasReadFavorites: !favoritesRead.isPending,
      hasPendingToggle: !!pendingToggle,
    };

    // Until the album is read, the favorite stays as it was rather than
    // going away at every skip.
    if (ids && albumRead.isPending) return;
    const key = trackId === null ? "" : `${trackId}:${reading.isFavorite}`;
    if (key === sentKey) return;
    sentKey = key;
    setLockScreenFavorite(
      trackId === null ? null : { trackId, isFavorite: reading.isFavorite },
    );
  }

  let updateQueued = false;
  function queueUpdate(): void {
    if (updateQueued) return;
    updateQueued = true;
    queueMicrotask(() => {
      updateQueued = false;
      update();
    });
  }

  function onPress(press: LockScreenFavorite): void {
    update();
    const { favorite, trackId, isFavorite } = reading;
    const isThisTrack = favorite !== null && press.trackId === trackId;
    // Like the player's heart, a tap waits for the last answer.
    if (isThisTrack && reading.hasReadFavorites && !reading.hasPendingToggle) {
      if (press.isFavorite !== isFavorite) {
        toggle
          .mutate({ ...favorite, starred: press.isFavorite })
          .catch(() => {});
      }
      return;
    }
    // Any other tap is put back: one that waited, or one for a track the
    // player has left. With nothing to show yet, update sets it once the
    // track's favorite is known.
    if (trackId === null) return;
    setLockScreenFavorite({
      trackId: press.trackId,
      isFavorite: isThisTrack ? isFavorite : !press.isFavorite,
    });
  }

  const stops = [
    favoritesQuery.subscribe(queueUpdate),
    albumQuery.subscribe(queueUpdate),
    queryClient.getMutationCache().subscribe(queueUpdate),
    onTrackHere(queueUpdate),
    onSessionChanged(queueUpdate),
    onLockScreenFavoritePress(onPress),
  ];
  update();

  return () => {
    for (const stop of stops) stop();
    favoritesQuery.destroy();
    albumQuery.destroy();
    toggle.reset();
    setLockScreenFavorite(null);
  };
}

/** A toggle of this song still in flight, from any screen or from here. */
function pendingToggleOf(
  favorite: TrackFavorite | null,
): ToggleFavorite | undefined {
  if (!favorite) return undefined;
  return queryClient
    .getMutationCache()
    .findAll({ mutationKey: libraryKeys.favorites(), status: "pending" })
    .map((mutation) => mutation.state.variables as ToggleFavorite)
    .findLast(
      (toggle) => toggle.kind === favorite.kind && toggle.key === favorite.key,
    );
}

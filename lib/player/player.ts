import { IS_IOS } from "@/constants/platform";
import {
  clearSavedQueue,
  readSavedQueue,
  restorableTracks,
  savePosition,
  saveQueue,
  streamAnswer,
  savedQueueTracks,
  type SavedQueue,
} from "@/lib/player/saved-queue";
import { notePlayer } from "@/lib/player/player-log";
import {
  addedAfter,
  addedEndIndex,
  asQueueEntries,
  inSection,
  insertedAt,
  insertIndexAfter,
  movedAcrossSections,
  movedBefore,
  withAddedNext,
  withoutQueuedIds,
  type QueueSection,
} from "@/lib/player/queue-edits";
import {
  libraryIdsOf,
  libraryTrackIdsOf,
  queueEntryId,
  queueTrackToPlayerTrack,
  queueTracksToPlayerTracks,
  toPlayerTrack,
  type PlayerAlbumContext,
  type PlayerClip,
  type PlayerTrack,
} from "@/lib/player/track-item";
import {
  currentAndNext,
  currentPosition,
  entryIdOf,
  entryIndex,
  inTurn,
  isPlaybackActive,
  player,
  trackAfter,
  type QueueToLoad,
  type PlaybackState,
  type RepeatMode,
  type SetAsideQueue,
} from "@/lib/player/player-state";
import {
  conversionFailedListeners,
  currentQueueRevision,
  listenerPauseListeners,
  missingFileListeners,
  playbackFailedListeners,
  sourceFailedListeners,
  publishSeekHere,
  playbackStateChangeListeners,
  previewLoadingListeners,
  previewMissingListeners,
  progressListeners,
  publishDisplayedTrack,
  publishModes,
  publishPlaybackState,
  publishQueue,
  queueSavedListeners,
  setProgress,
  trackStartedListeners,
  wireEngineOnSubscribe,
} from "@/lib/player/player-store";
import {
  asPlayerTrack,
  engineTrackWithUrl,
  followCachedFiles,
  heldEngineTrack,
  playingStreamAhead,
  readQueueQuality,
  refreshTranscoding,
  shownTrack,
  sourceOf,
  startingEngineTrack,
  isResolvedStream,
  switchToLocalFiles,
  toEngineTrack,
  updatePrefetchWindow,
  waitsForSource,
  withCurrentToken,
  type SourceStep,
} from "@/lib/player/track-sources";
import {
  findPreviewSource,
  forgetPreviewSources,
  isClipUrl,
  knownPreviewSource,
  rejectPreviewSource,
} from "@/lib/player/preview-sources";
import {
  levelCurrentAndNext,
  levelFromTheTop,
  markCurrentTrackHeard,
  resendVolume,
  wireLevelling,
} from "@/lib/player/levelling";
import {
  answerCastUrls,
  moveCast,
  readCastDevice,
  sendCastUrls,
} from "@/lib/player/cast-playback";
import { remoteRoute } from "@/lib/player/remote-route";
import { readLibraryQueue, type SongList } from "@/lib/player/song-list";
import {
  followQueueToSleep,
  sleepTimerEnded,
  turnOffSleepTimer,
} from "@/lib/player/sleep-timer";
import {
  REPEAT_BUTTON,
  SHUFFLE_BUTTON,
  configureEngine,
  engineConfigureStarted,
  onEngineConfigured,
} from "@/lib/player/engine-setup";
import {
  carShelfPlaylistIds,
  followCarPick,
  forgetCarShelves,
  handOffCarPicks,
  leaveCarShelfAccount,
} from "@/lib/player/car-shelves";
import {
  audioCacheReady,
  cancelTranscodes,
  cachedFilePath,
  checkConversion,
  conversionEndsBefore,
  dropUnplayableFile,
  markPlayed,
  onCachedFilesChange,
  sessionRefused,
  setStreamAheadReader,
  takeLostFile,
} from "@/lib/offline/audio-cache";
import { enginePathExists } from "@/lib/offline/download";
import {
  isOffline,
  networkKnown,
  onMeteredChange,
  onNetworkChange,
} from "@/lib/offline/network";
import {
  canPlayNow,
  forgetLostSave,
  onSavedFilesChange,
  savedFilePath,
  savedLibraryReady,
  setPlayingTrack,
} from "@/lib/offline/saved-library";
import { forgetLoudness } from "@/lib/player/loudness";
import {
  getPlaybackSettings,
  onPlaybackSettingsChange,
  playbackSettingsReady,
  setPlaybackSettings,
} from "@/lib/player/playback-settings";
import { conversionOfUrl } from "@/lib/api/transcoding";
import { fetchServerHealth } from "@/lib/server-health";
import { limitQueue } from "@/lib/player/queue-limit";
import { getLibraryRadio } from "@/lib/api/radio";
import { recordPlaylistPlay } from "@/lib/playlist-plays";
import {
  hasRadioSeed,
  radioContext,
  radioExclude,
  radioSeedFor,
  type RadioStart,
  type RadioStation,
} from "@/lib/player/radio";
import type { LibraryQueueTrack, Track } from "@/lib/types/library";
import {
  Cast,
  PlayerQueue,
  TrackPlayer,
  type NotificationButtonEvent,
  type RepeatMode as EngineRepeatMode,
  type TrackItem,
} from "react-native-nitro-player";
// The engine's native callbacks hold a single listener each — registering
// directly on TrackPlayer would clobber the engine's own hooks (useNowPlaying
// and friends), which all multiplex through this manager. The manager is not
// re-exported from the package root, so this reaches into its module; the
// dependency is pinned to an exact version because this path is internal.
import { callbackManager } from "react-native-nitro-player/src/hooks/callbackManager";

// The app reaches the facade's other modules through here.
export {
  currentPosition,
  isPlaybackActive,
  type PlaybackProgress,
  type PlaybackState,
  type RepeatMode,
  type TrackProgress,
} from "@/lib/player/player-state";
export {
  controlledDevice,
  hasQueue,
  isPlayerOn,
  onCastFailed,
  onPlayerHereChange,
  onShownProgress,
  onTrackHere,
  publishRemotePlayer,
  remotePlayerShown,
  shownPosition,
  tickRemoteProgress,
  trackHere,
  useControlledAutoplay,
  useControlledDevice,
  usePlaybackStateHere,
  useTrackHere,
  type ControlledDevice,
  type RemoteAnchor,
  type RemotePlayer,
  onConversionFailed,
  onListenerPause,
  onMissingFile,
  onPlaybackFailed,
  onSourceFailed,
  onPlaybackStateChange,
  onPreviewLoading,
  onPreviewMissing,
  onProgress,
  onQueueSaved,
  onTrackStarted,
  useAndroidAutoConnected,
  useCastDeviceName,
  useCurrentTrack,
  useHasQueue,
  useNextTrack,
  usePlaybackState,
  usePlaybackStateOf,
  usePlayerModes,
  useProgress,
  useQueue,
  type ConversionFailure,
  type MissingFile,
  type PlayerModes,
  type PreviewMissing,
  type QueueSaved,
  type QueueSnapshot,
} from "@/lib/player/player-store";
export {
  leaveCastDevice,
  lookForCastDevices,
  playOnCastDevice,
  setCastQuality,
  setCastRelay,
  setGoogleCast,
} from "@/lib/player/cast-playback";
export {
  canRelayToCast,
  castAvailable,
  castNeedsRelay,
  relaysToCastDevice,
} from "@/lib/player/cast-relay";
export {
  onLockScreenFavoritePress,
  setLockScreenFavorite,
  type LockScreenFavorite,
} from "@/lib/player/lock-screen-favorite";
export { shelveForCar } from "@/lib/player/car-shelves";
export {
  addSleepMinutes,
  sleepAfter,
  sleepAtSongEnd,
  sleepAtSourceEnd,
  turnOffSleepTimer,
  useSleepSource,
  useSleepTimer,
} from "@/lib/player/sleep-timer";
export {
  hereOnly,
  setRemoteRoute,
  type RemoteRoute,
} from "@/lib/player/remote-route";

/**
 * The player facade — the only part of the app that plays through the audio
 * engine; the car screens use it only to draw. Every sound goes through here,
 * owned tracks and preview clips alike.
 * One engine holds one thing, so starting either replaces the other; no
 * coordination between them is needed.
 *
 * The facade keeps one playlist — the queue — and rebuilds it per play.
 * Transport (next, previous, shuffle, repeat) operates on that queue. The
 * only others are Android Auto's shelves (see shelveForCar), whose songs play
 * once a pick hands them to the queue. A clip can also play in the queue's
 * place and give it back afterwards (see playInPlaceOfQueue).
 *
 * The app imports the facade from this module alone. Its other parts sit
 * beside it and come out through here: the shared state (player-state), the
 * hooks and listeners (player-store), track sources, levelling, Google Cast
 * (cast-playback), Android Auto's shelves (car-shelves), the sleep timer, the
 * lock-screen favorite and the engine's setup.
 */

/** The name the engine shows for the current playlist. */
const PLAYLIST_NAME = "Aurral";

/** Engine asks already being answered, by playlist and queue entry. */
const resolvingEntries = new Set<string>();
/** Failed conversion streams waiting on Aurral, by playlist and queue entry. */
const recoveringEntries = new Set<string>();
/** Files that failed that the player is finding another source for, likewise. */
const lostFileEntries = new Set<string>();
/** Files that failed in the queue. Their stream can come too late for their turn. */
const failedInQueue = new Set<string>();
/** Preview failures being handled, by playlist, queue entry and stream. */
const failingPreviews = new Set<string>();
/**
 * Seconds a track plays on from where it started, restarted or was moved to
 * before it counts as playing, which ends a run of failures.
 */
const PLAYED_ON_SECONDS = 10;
/**
 * Tries at a source the playing track waits on, with waits doubling from
 * a second between them, about 30 seconds of waiting in all.
 */
const SOURCE_TRIES = 6;
const SOURCE_RETRY_MS = 1_000;
/** How far before a track's listed end the engine starts a stream at the latest. */
const STREAM_END_OVERLAP_SECONDS = 0.5;
/**
 * Seconds a waiting track holds off while the server's refusal is checked,
 * so a session check that never answers doesn't leave it silent for good.
 */
const SESSION_WAIT_POLLS = 60;
/** Tracks in a row that gave up on a source before the player pauses. */
const FAILURES_IN_A_ROW = 3;
/** Seconds into a song before the preview after it is looked up, as on the web. */
const PREPARE_NEXT_AFTER_SECONDS = 5;
/** A stream that fails can move a little before it stops, with no sound. */
const PREVIEW_HEARD_SECONDS = 1;

/** A mark to pass to takeOverQueue's `idleSince`. */
export function listenerPlayCount(): number {
  return player.listenerPlays;
}

onEngineConfigured(() => {
  callbackManager.subscribeToNotificationButtonPress(handleCarButton);
  // Set once for every track, so a press flips it for every track.
  showModesOnButtons();
  TrackPlayer.onTracksNeedUpdate((tracks) => {
    if (handOffCarPicks(tracks)) return;
    // The iPhone's engine asks about a track that has a source only once it
    // failed: a file while it waits its turn, and a stream that iOS can move
    // past before the engine gives up.
    const toResolve = tracks.filter(({ id, url }) => {
      const item = player.queueOrder[entryIndex(id)];
      if (!item || url === "") return true;
      if (!url.startsWith("/")) {
        sourceFailedListeners.emit(item);
        return true;
      }
      // It also asks about a current one that only stalls. Dropping a file
      // gives the engine its stream, as clearing the cache does.
      if (
        id === entryIdOf(player.currentEventTrack) ||
        !enginePathExists(url) ||
        !dropUnplayableFile(item.id, url)
      ) {
        return true;
      }
      failedInQueue.add(`${player.currentPlaylistId}:${id}`);
      return false;
    });
    void resolveEngineTracks(toResolve).catch(() => {});
  });
});

/**
 * Ready the engine for a car that opened the app with no screen, and delete
 * leftover playlists the car could still play while nothing is queued.
 */
export function preparePlayer(): Promise<void> {
  return inTurn(async () => {
    await configureEngine();
    if (player.queueOrder.length === 0) await deleteEnginePlaylists();
  });
}

/**
 * Delete every playlist the engine holds, not only the facade's queue. The
 * engine saves its playlists to disk and loads them back when it starts, and
 * each saved track keeps its stream URL, session token included. The facade
 * forgets its playlist id on a restart, so without this every cold start
 * leaves one more playlist behind.
 *
 * Pocket is the engine's only user, and a restore rebuilds the queue from
 * pocket's own saved record, so nothing the engine kept is needed. Best
 * effort: one playlist that will not delete does not stop the others, and a
 * failure here must not stop the restore or the sign-out that asked for it.
 */
async function deleteEnginePlaylists(): Promise<void> {
  // This run's car shelves are no leftovers: the car may still pick from them.
  const shelfPlaylistIds = await carShelfPlaylistIds();
  try {
    const deletes = PlayerQueue.getAllPlaylists()
      .filter((playlist) => !shelfPlaylistIds.has(playlist.id))
      .map((playlist) => PlayerQueue.deletePlaylist(playlist.id));
    await Promise.allSettled(deletes);
  } catch {}
}

/**
 * Play one item, replacing whatever is playing. Callers that hold a library
 * track should use playAlbumFromTrack instead.
 *
 * Taps are not awaited by the UI, so overlapping calls are chained: each
 * replacement runs whole, and the last tap wins. Interleaved, one call could
 * play against a playlist another call just deleted.
 */
export function playItem(item: PlayerClip): Promise<void> {
  const track = clipTrack(item);
  const remote = remoteRoute();
  if (remote) return remote.playClip(track);
  player.queueClaims++;
  return inTurn(async () => {
    await replaceAndPlay([track], track.id, null);
  });
}

/**
 * A preview clip is not a library track: it has no ids, and no play of it is
 * ever reported.
 */
function clipTrack(item: PlayerClip): PlayerTrack {
  return {
    ...item,
    streamPath: null,
    coverPath: null,
    trackMbid: null,
    artistMbid: null,
    albumMbid: null,
    favorite: null,
  };
}

/**
 * Play a clip in the queue's place, as a download awaiting review does. The
 * queue isn't lost: it comes back paused where it was once the clip ends or
 * fails, or on returnToQueue or next. A clip in place of another keeps the
 * queue the first one set aside.
 */
export function playInPlaceOfQueue(item: PlayerClip): Promise<void> {
  const track = clipTrack(item);
  const remote = remoteRoute();
  if (remote) return remote.playInPlaceOfQueue(track);
  player.queueClaims++;
  return inTurn(async () => {
    const aside = player.standIn ? player.standIn.queue : queueToSetAside();
    await replaceAndPlay([track], track.id, null, null, aside);
  });
}

/** The queue as it stands, or null when there's no library queue. */
function queueToSetAside(): SetAsideQueue | null {
  const album = player.queueAlbumContext;
  const current =
    player.queueOrder[entryIndex(entryIdOf(player.displayedTrack))];
  if (!album || !current) return null;
  // A restored queue may not have reached its position on the engine yet.
  const restored =
    player.pendingRestoreSeek?.trackId === queueEntryId(current)
      ? player.pendingRestoreSeek
      : null;
  return {
    items: player.queueOrder,
    original: player.originalOrder,
    current,
    // A queue that played out comes back where its last track is parked.
    position: restored?.position ?? currentPosition(),
    duration: player.progressSnapshot.duration,
    album,
    station: player.queueStation,
    shuffle: player.shuffleOn,
    removed: player.removedFromQueue,
  };
}

/** The clip playing in the queue's place, or null. */
export function clipInPlaceOfQueue(): string | null {
  const remote = remoteRoute();
  if (remote) return remote.clipInPlaceOfQueue();
  return player.standIn?.clipId ?? null;
}

function standsIn(track: PlayerTrack | null): track is PlayerTrack {
  return player.standIn !== null && entryIdOf(track) === player.standIn.clipId;
}

/**
 * Give the queue back from the clip playing in its place, paused where it
 * was. With none set aside, the player stops and clears. Only while `clipId`,
 * or with none given any clip, still plays in the queue's place.
 */
export function returnToQueue(clipId?: string): Promise<void> {
  const remote = remoteRoute();
  if (remote) return remote.returnToQueue(clipId);
  return putQueueBack(clipId, false);
}

function putQueueBack(
  clipId: string | undefined,
  play: boolean,
): Promise<void> {
  return inTurn(async () => {
    const from = player.standIn;
    if (!from || (clipId !== undefined && from.clipId !== clipId)) return;
    const aside = from.queue;
    if (!aside) {
      await clearPlayer();
      return;
    }
    // A new session may have replaced the token the URLs were built with.
    const items = aside.items.map(withCurrentToken);
    const current = items[aside.items.indexOf(aside.current)];
    try {
      // In the order it had, under the shuffle the listener has now.
      await loadQueueAt({
        ...aside,
        items,
        original: aside.original.map(withCurrentToken),
        current,
        shuffle: player.shuffleOn,
        repeat: player.repeatMode,
        play,
      });
    } catch (error) {
      // Kept for another try, unless the queue already came back.
      if (player.queueOrder !== items) player.standIn = from;
      throw error;
    }
    // A clip the engine was still trying to load, or a tap on play meanwhile,
    // can leave it set to play, which the queue would take up.
    if (!play && !player.casting) await TrackPlayer.pause();
    player.removedFromQueue = aside.removed;
    if (!player.currentPlaylistId || player.shuffleOn === aside.shuffle) return;
    if (player.shuffleOn) {
      await shuffleUpcomingAfter(
        queueEntryId(current),
        player.currentPlaylistId,
      );
    } else {
      await restoreOriginalOrder();
    }
    refillFromSongList();
  });
}

/** Nothing to give back: the player stops and shows nothing. */
async function clearPlayer(): Promise<void> {
  player.queueClaims++;
  const playlistId = player.currentPlaylistId;
  player.currentPlaylistId = null;
  clearQueueState();
  try {
    await TrackPlayer.pause();
  } catch {}
  if (playlistId) {
    await PlayerQueue.deletePlaylist(playlistId).catch(() => {});
  }
  await followEngineRepeat();
}

/**
 * Put the engine's repeat in step: the controls' mode, or off for a clip in
 * the queue's place.
 */
async function followEngineRepeat(): Promise<void> {
  const holdOff = player.standIn !== null && player.repeatMode !== "off";
  if (holdOff === player.repeatHeldOff) return;
  player.repeatHeldOff = holdOff;
  await TrackPlayer.setRepeatMode(
    ENGINE_REPEAT_MODE[holdOff ? "off" : player.repeatMode],
  );
}

/**
 * How a play leaves shuffle. True or false sets it for the new queue, as the
 * Shuffle and Play buttons do; left out, it stays as it is, as for a tapped
 * song. Set inside the play, so the old queue isn't reordered on its way out
 * and a play that doesn't start leaves shuffle alone.
 */
export type PlayOptions = { shuffle?: boolean };

/**
 * Play one track from an album, queueing the whole album in order. The whole
 * album — not just the remainder — so previous can walk back past the tapped
 * track and repeat-all cycles the full album. A queue length set in Settings
 * cuts it to the tapped track and the ones after it. Returns false — not an
 * error —
 * when the tapped track cannot play: Aurral has no readable file for it, or
 * the session token is gone, or the phone is offline and the track isn't saved.
 */
export async function playAlbumFromTrack(
  tracks: Track[],
  startTrack: Track,
  album: PlayerAlbumContext,
  { shuffle }: PlayOptions = {},
): Promise<boolean> {
  const startItem = toPlayerTrack(startTrack, album);
  const remote = remoteRoute();
  if (remote) {
    if (!startItem) return false;
    const items = toPlayerTracks(tracks, album);
    const sent = items.some((item) => item.id === startItem.id)
      ? items
      : [startItem];
    return remote.play(sent, startItem.id, album, shuffle);
  }
  if (!startItem || !canPlayNow(startItem.id)) return false;

  const items = playableNow(
    tracks
      .map((track) => toPlayerTrack(track, album))
      .filter((item): item is PlayerTrack => item !== null),
  );

  // A stale or still-loading track list may not hold the tapped track, and the
  // engine refuses to start a track that is not in the playlist. Queue the
  // tapped track alone rather than fail.
  const queued = items.some((item) => item.id === startItem.id)
    ? items
    : [startItem];

  player.queueClaims++;
  await inTurn(() => {
    setShuffleFor(shuffle);
    return replaceAndPlay(queued, startItem.id, album);
  });
  return true;
}

/** The listener's own queue, even while a clip plays in its place. */
function addedToCarryOver(): PlayerTrack[] {
  const aside = player.standIn?.queue;
  if (aside) return addedAfter(aside.items, queueEntryId(aside.current));
  return player.queueAlbumContext
    ? addedAfter(player.queueOrder, entryIdOf(player.displayedTrack))
    : player.addedBeforeClip;
}

/**
 * Returns how many of `tracks` the queue took, after the queue length in
 * Settings. The listener's own queue stays, right after the started track.
 * Given `setAside`, the queue is a clip in the place of that queue.
 */
async function replaceAndPlay(
  tracks: PlayerTrack[],
  startId: string,
  album: PlayerAlbumContext | null,
  station: RadioStation | null = null,
  setAside?: SetAsideQueue | null,
): Promise<number> {
  player.listenerPlays++;
  await Promise.all([
    configureEngine(),
    playbackSettingsReady(),
    networkKnown(),
  ]);
  // Under shuffle the queue comes out shuffled with the started track first,
  // so none of it sits behind the track as if already heard. A list that
  // names a song twice queues a copy of it.
  const source = limitQueue(
    asQueueEntries(tracks, []),
    startId,
    getPlaybackSettings().queueLimit,
    player.shuffleOn,
  );
  const waiting = addedToCarryOver();
  const added = album
    ? asQueueEntries(waiting.map(withCurrentToken), source.queue)
    : [];
  // The started track is never a copy, so its id is its queue id too.
  const items = withAddedNext(source.queue, startId, added);
  const original = withAddedNext(source.original, startId, added);
  player.addedBeforeClip = album ? [] : waiting;
  readQueueQuality();
  // Known before the engine reports on the clip, which can fail at once.
  player.standIn =
    setAside === undefined ? null : { clipId: startId, queue: setAside };
  await followEngineRepeat();

  if (player.currentPlaylistId) {
    await PlayerQueue.deletePlaylist(player.currentPlaylistId);
  }
  const playlistId = await PlayerQueue.createPlaylist(PLAYLIST_NAME);
  player.currentPlaylistId = playlistId;
  player.skippedForSource.clear();
  player.queueOrder = items;
  player.originalOrder = original;
  player.queueAlbumContext = album;
  player.queueStation = station;
  player.removedFromQueue = [];
  player.lastTopUpKey = null;
  // Show the started track now, not on the engine's track-change event, so
  // the mini player appears with the tap. The engine's event re-delivers
  // the same object, which listeners compare away.
  player.endedAtQueueEnd = false;
  player.pendingRestoreSeek = null;
  player.wantsPlay = true;
  resetProgress();
  const startIndex = items.findIndex((item) => item.id === startId);
  setDisplayedTrack(items[startIndex] ? shownTrack(items[startIndex]) : null);
  followEngineState();
  refreshQueueSnapshot();
  const starting = startingEngineTrack(items[startIndex]);
  showSourceOf(starting);
  await PlayerQueue.addTracksToPlaylist(
    playlistId,
    items.map((item, index) =>
      index === startIndex ? starting : toEngineTrack(item),
    ),
  );
  // Without an index the engine loads from the top and reports the first track,
  // which would replace the started one on screen. The load already puts the
  // started track in place, so a playSong after it would start the track over.
  await PlayerQueue.loadPlaylist(playlistId, startIndex);
  await TrackPlayer.play();
  return source.queue.length;
}

/**
 * Tries `step` with doubling waits while `wanted` holds. Null once every try
 * failed, for the queue to move on; undefined once the track isn't wanted.
 */
async function triedSource<T>(
  item: PlayerTrack,
  wanted: () => boolean,
  step: () => SourceStep<T>,
): Promise<T | null | undefined> {
  const entry = queueEntryId(item);
  let failures = 0;
  let heldFailures = 0;
  let backoffs = 0;
  let sessionWaits = 0;
  let held = false;
  let handedOff = false;
  for (;;) {
    const next = step();
    if ("ready" in next) return next.ready;
    if ("missing" in next) return null;
    const heldForTap =
      player.pendingRestoreSeek?.trackId === entry &&
      !player.pendingRestoreSeek.resumesPlaying;
    // The tap on play starts the tries over.
    if (held && !heldForTap) {
      backoffs = 0;
      heldFailures = 0;
    }
    held = heldForTap;
    // Nothing goes to Aurral while the session check is out, for a while, or
    // for a held track that has had its tries.
    const onSession = sessionRefused() && sessionWaits < SESSION_WAIT_POLLS;
    const idle = onSession || (heldForTap && heldFailures >= SOURCE_TRIES);
    const result = idle ? null : await next.attempt();
    if (result !== null) return result;
    if (!wanted()) return undefined;
    if ("missing" in step()) return null;
    let delay = SOURCE_RETRY_MS;
    if (isOffline()) {
      // It can't play offline, so the nearest saved track does, as at a
      // track change. Moving there ends this wait.
      if (!handedOff && isUnplayableNow(entry)) {
        handedOff = true;
        skipUnplayable(entry, 1, isPlaybackActive());
      }
    } else if (onSession) {
      sessionWaits++;
    } else if (!idle) {
      if (heldForTap) heldFailures++;
      else if (++failures >= SOURCE_TRIES) return null;
      delay = SOURCE_RETRY_MS * 2 ** Math.min(backoffs++, 5);
    }
    await new Promise((resolve) => setTimeout(resolve, delay));
    if (!wanted()) return undefined;
  }
}

/**
 * The source of the track the engine asked about: null when every try failed,
 * or its waiting source once the track is no longer wanted.
 */
async function playingEngineTrack(
  item: PlayerTrack,
  wanted: () => boolean,
): Promise<TrackItem | null> {
  const source = await triedSource(item, wanted, () => sourceOf(item));
  return source === undefined ? toEngineTrack(item) : source;
}

/**
 * The engine gave up on a conversion stream: it restarts where it stopped once
 * Aurral makes the conversion again, or at once on a play.
 */
function recoverConversion(wasPlaying: boolean): void {
  if (player.casting) return;
  const playlist = player.currentPlaylistId;
  const failed = player.currentEventTrack;
  if (!playlist || !failed) return;
  const entry = queueEntryId(failed);
  const key = `${playlist}:${entry}`;
  if (recoveringEntries.has(key)) return;
  recoveringEntries.add(key);
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    recoveringEntries.delete(key);
  };
  const moves = player.lastTrackChange.count;
  const wanted = () =>
    playlist === player.currentPlaylistId &&
    player.lastTrackChange.count === moves;
  const run = async () => {
    const onEngine = (await TrackPlayer.getState()).currentTrack;
    const quality =
      onEngine?.id === entry ? conversionOfUrl(onEngine.url) : undefined;
    const item = player.queueOrder[entryIndex(entry)];
    const streamPath = item?.streamPath;
    if (!quality || !streamPath || !wanted()) return;
    const restarts = player.streamRestarts;
    notePlayer(
      `conversion stream stopped entry=${entry} at=${Math.floor(currentPosition())}s restarts=${restarts}`,
    );
    if (restarts >= SOURCE_TRIES) {
      void moveOnFrom(item, wanted);
      return;
    }
    // Waiting on Aurral, as for a conversion that hasn't started.
    showSourceOf(toEngineTrack(item));
    if (restarts > 0) {
      const delay = SOURCE_RETRY_MS * 2 ** Math.min(restarts - 1, 5);
      await new Promise((resolve) => setTimeout(resolve, delay));
      if (!wanted()) return;
    }
    const back = await triedSource(item, wanted, () =>
      player.playbackState === "playing"
        ? { ready: false }
        : {
            attempt: async () =>
              (await checkConversion(streamPath, quality)) || null,
          },
    );
    if (back === undefined || !wanted()) return;
    if (back === null) {
      void moveOnFrom(item, wanted);
      return;
    }
    showSourceOf(heldEngineTrack(item));
    if (!back) return;
    const resumes = wasPlaying && player.playbackState !== "paused";
    const position = currentPosition();
    // Aurral makes the conversion, so a stream that fails from here may have
    // been asked for past the audio's end: the track can list a longer length
    // than its file has, and a seek into the difference finds nothing.
    const restartsAt =
      item.duration > 0
        ? Math.min(position, item.duration - STREAM_END_OVERLAP_SECONDS)
        : position;
    if (
      restartsAt > 0 &&
      (await conversionEndsBefore(streamPath, quality, restartsAt))
    ) {
      if (wanted()) playOnPast(item, wanted, resumes);
      return;
    }
    if (!wanted()) return;
    player.streamRestarts++;
    notePlayer(
      `conversion stream restarting entry=${entry} at=${Math.floor(position)}s plays=${resumes}`,
    );
    player.playingFrom = { entryId: entry, position };
    // The restarted stream can fail before these return.
    release();
    await TrackPlayer.seek(position);
    if (resumes) await TrackPlayer.play();
  };
  void run()
    .catch(() => {})
    .finally(release);
}

/**
 * The engine stopped on a file that's gone, as when Android clears the cache
 * folder for room while the app runs, or on a fetched one that won't play,
 * which is dropped. The track plays on from its stream, or offline the nearest
 * track on the phone plays, with a word on why. With no other source, the
 * player moves on. A saved file that's still there is left as it was.
 */
function recoverLostFile(wasPlaying: boolean): void {
  const playlist = player.currentPlaylistId;
  const failed = player.currentEventTrack;
  if (player.casting || !playlist || !failed) return;
  const entry = queueEntryId(failed);
  // The engine can report one failure more than once.
  const key = `${playlist}:${entry}`;
  if (lostFileEntries.has(key)) return;
  lostFileEntries.add(key);
  const duration = player.progressSnapshot.duration;
  const moves = player.lastTrackChange.count;
  // The engine reports the track again as its source changes.
  const wanted = () =>
    playlist === player.currentPlaylistId &&
    (player.lastTrackChange.count === moves ||
      player.lastTrackChange.entryId === entry);
  const run = async () => {
    const engine = await TrackPlayer.getState();
    const onEngine = engine.currentTrack;
    // The engine's, as a seek it failed to open the file for never reports
    // progress here.
    const position = engine.currentPosition;
    const item = player.queueOrder[entryIndex(entry)];
    if (!item || onEngine?.id !== entry || !wanted()) return;
    // A file's path starts with "/"; a stream's failure is another matter,
    // unless it only just took the place of a file that failed.
    const isFile = onEngine.url.startsWith("/");
    const cameTooLate = failedInQueue.delete(key) && position < 1;
    if (!isFile && !cameTooLate) return;
    const isThere = isFile && enginePathExists(onEngine.url);
    if (isThere && !dropUnplayableFile(item.id, onEngine.url)) return;
    const lostSave = forgetLostSave(item.id);
    if (isUnplayableNow(entry)) {
      skipUnplayable(entry, 1, wasPlaying, lostSave);
      return;
    }
    const source = toEngineTrack(item);
    if (source.url === onEngine.url && !cameTooLate) {
      // Nothing names another source yet, as for a file being saved again.
      notePlayer(`file gone with no other source, moving on entry=${entry}`);
      skipUnplayable(entry, 1, wasPlaying, true);
      return;
    }
    notePlayer(
      `file ${isThere || cameTooLate ? "won't play" : "gone"}, playing on from the stream entry=${entry} at=${Math.floor(position)}s`,
    );
    // Partway in, as after a seek, it picks up there, as a rebuilt queue does.
    if (position >= 1) {
      player.pendingRestoreSeek = {
        trackId: entry,
        position,
        duration,
        ...(wasPlaying ? { resumesPlaying: true } : {}),
      };
    }
    // iOS never loads what's put in a failed track's place.
    if (IS_IOS) {
      await inTurn(async () => {
        // A tap shows its track before the engine is on it.
        if (!wanted() || entryIdOf(player.displayedTrack) !== entry) return;
        await rebuildQueue({ position, duration, plays: wasPlaying });
      });
      return;
    }
    await resolveEngineTracks([source]);
    if (!wanted()) return;
    if (position >= 1) await TrackPlayer.seek(position);
    if (wasPlaying) await TrackPlayer.play();
  };
  void run()
    .catch(() => {})
    .finally(() => lostFileEntries.delete(key));
}

/**
 * Past a track whose audio ended before the place asked for: what the end of
 * the track would have done, with no word of a failure.
 */
function playOnPast(
  item: PlayerTrack,
  wanted: () => boolean,
  resumes: boolean,
): void {
  void inTurn(async () => {
    if (!player.currentPlaylistId || !wanted()) return;
    const entry = queueEntryId(item);
    const onEngine = (await TrackPlayer.getState()).currentTrack;
    if (onEngine && onEngine.id !== entry) return;
    notePlayer(`conversion ended before the seek entry=${entry}`);
    if (player.repeatMode === "one") {
      await TrackPlayer.seek(0);
      if (resumes) await TrackPlayer.play();
      return;
    }
    if (
      entryIndex(entry) + 1 < player.queueOrder.length ||
      player.repeatMode === "all"
    ) {
      await TrackPlayer.skipToNext();
      if (resumes) await TrackPlayer.play();
      return;
    }
    await TrackPlayer.pause();
    showSourceOf(heldEngineTrack(item));
    parkAtQueueEnd();
    // The pause's own save can land before the park, or not come at all.
    persistQueue();
  });
}

/**
 * Moves past a track whose source never came, and tells the listener why.
 * Pauses on it instead at the queue's end, after FAILURES_IN_A_ROW, or once
 * the whole queue has failed. `resumes` plays on after a failed stream, which
 * leaves the engine paused.
 */
function moveOnFrom(
  item: PlayerTrack,
  wanted: () => boolean,
  resumes = false,
): Promise<void> {
  return inTurn(async () => {
    const playlistId = player.currentPlaylistId;
    if (!playlistId || !wanted()) return;
    const entry = queueEntryId(item);
    // The engine's own word on where it is: a tap elsewhere can have moved it
    // before its event got here.
    const onEngine = (await TrackPlayer.getState()).currentTrack;
    if (onEngine && onEngine.id !== entry) return;
    player.skippedForSource.add(`${playlistId}:${entry}`);
    const target = nearestPlayable(entry, 1);
    const paused =
      !target ||
      player.skippedForSource.size >= FAILURES_IN_A_ROW ||
      player.skippedForSource.has(`${playlistId}:${queueEntryId(target)}`);
    notePlayer(
      `source given up entry=${entry} preview=${item.isPreview === true} paused=${paused}`,
    );
    const failure = { track: item, paused };
    if (item.isPreview) previewMissingListeners.emit(failure);
    else conversionFailedListeners.emit(failure);
    if (paused || !target) {
      player.wantsPlay = false;
      await TrackPlayer.pause();
      showSourceOf(toEngineTrack(item));
      followEngineState();
      return;
    }
    const at = entryIndex(queueEntryId(target));
    if (at === entryIndex(entry) + 1) {
      await TrackPlayer.skipToNext();
    } else {
      // Unlike the skip to the next track, this one doesn't ask for a source.
      await TrackPlayer.skipToIndex(at);
      if (toEngineTrack(target).url === "") askForSource(target);
    }
    if (resumes) await TrackPlayer.play();
  });
}

/**
 * The engine moved off a track streaming its conversion or its preview: the
 * track waits for its source again, a file once fetched or a stream of its own
 * when it plays.
 */
function withdrawStream(entryId: string): void {
  const url = player.streamed?.url;
  player.streamed = null;
  void inTurn(async () => {
    const item = player.queueOrder[entryIndex(entryId)];
    // Unless the engine came back to it, holding its stream again.
    if (
      !player.currentPlaylistId ||
      !item ||
      player.streamed?.entryId === entryId
    )
      return;
    const source = toEngineTrack(item);
    if (source.url !== url) await TrackPlayer.updateTracks([source]);
  });
}

/**
 * Ask for a track's source as the engine would, after a move the engine
 * doesn't ask after.
 */
function askForSource(item: PlayerTrack): void {
  void resolveEngineTracks([toEngineTrack(item)]).catch(() => {});
}

async function resolveEngineTracks(tracks: TrackItem[]): Promise<void> {
  const playlist = player.currentPlaylistId;
  // A Cast device loads its own URLs. The phone's is asked for on a play here.
  if (!playlist || player.casting) return;
  // The engine asks only for the track it's on, so a move to another one
  // ends the wait, and so does a new queue. A move back keeps it going.
  const moves = player.lastTrackChange.count;
  for (const track of tracks) {
    const item = player.queueOrder[entryIndex(track.id)];
    if (!item) continue;
    const key = `${playlist}:${track.id}`;
    if (resolvingEntries.has(key)) continue;
    resolvingEntries.add(key);
    // Asked for again, it's converting again, not given up on.
    if (player.skippedForSource.delete(key)) showSourceOf(track);
    const wanted = () =>
      playlist === player.currentPlaylistId &&
      (player.lastTrackChange.count === moves ||
        player.lastTrackChange.entryId === track.id);
    let resolved: TrackItem | null;
    try {
      resolved = await playingEngineTrack(item, wanted);
    } finally {
      resolvingEntries.delete(key);
    }
    if (playlist !== player.currentPlaylistId) return;
    if (resolved === null) {
      // The original would ignore the profile.
      void moveOnFrom(item, wanted);
      continue;
    }
    // A cover can arrive while the track waits.
    const latest = player.queueOrder[entryIndex(track.id)];
    if (latest && latest !== item) {
      resolved = engineTrackWithUrl(latest, resolved.url);
    }
    if (entryIndex(track.id) >= 0) {
      if (isResolvedStream(latest, resolved.url)) {
        // A move the engine doesn't ask after can get here before its event.
        if (player.streamed && player.streamed.entryId !== track.id) {
          withdrawStream(player.streamed.entryId);
        }
        player.streamed = { entryId: track.id, url: resolved.url };
      }
      await TrackPlayer.updateTracks([resolved]);
      // Replacing the current item's source can leave its track ID unchanged.
      if (playlist === player.currentPlaylistId) {
        showSourceOf(resolved);
        notePreviewLoading();
      }
    }
  }
}

/** Tells the preview watch that the current one has its source. */
function notePreviewLoading(): void {
  const current = player.displayedTrack;
  if (!current?.isPreview || !player.wantsPlay || player.casting) return;
  const queued = player.queueOrder[entryIndex(queueEntryId(current))];
  if (queued && !waitsForSource(queued)) {
    previewLoadingListeners.emit(queueEntryId(current));
  }
}

/** The song and the one after it that the last lookup was for. */
let preparedNext: string | null = null;

/**
 * Has Aurral find what the next song plays while this one does, so a preview
 * follows with no wait.
 */
function prepareNextPreview(): void {
  const playlist = player.currentPlaylistId;
  const current = player.displayedTrack;
  const next = current && trackAfter(current);
  if (!playlist || !next?.isPreview || isOffline()) return;
  const entry = queueEntryId(next);
  const key = `${playlist}:${entryIdOf(current)}:${entry}`;
  if (key === preparedNext) return;
  preparedNext = key;
  if (knownPreviewSource(next) && toEngineTrack(next).url === "") return;
  void findPreviewSource(next).then((source) => {
    if (!source || playlist !== player.currentPlaylistId) return;
    if (player.casting) {
      sendCastUrls();
      return;
    }
    void inTurn(async () => {
      const item = player.queueOrder[entryIndex(entry)];
      if (
        !item ||
        playlist !== player.currentPlaylistId ||
        entryIdOf(player.displayedTrack) === entry
      ) {
        return;
      }
      const ready = toEngineTrack(item);
      if (ready.url !== "") await TrackPlayer.updateTracks([ready]);
    });
  });
}

/**
 * Moves on from a preview that failed: a whole song to its clip, and a clip to
 * the next song. One already heard skips its clip, which would start it over.
 */
export function failPreview(entryId: string): void {
  // Any stream stops with no connection, so this says nothing of the song.
  if (isOffline()) return;
  const playlist = player.currentPlaylistId;
  const failedUrl = player.streamed?.url ?? "";
  // The engine can report one failure more than once.
  const key = `${playlist}:${entryId}:${failedUrl}`;
  if (failingPreviews.has(key)) return;
  failingPreviews.add(key);
  const moves = player.lastTrackChange.count;
  void inTurn(async (): Promise<PlayerTrack | null> => {
    const item = player.queueOrder[entryIndex(entryId)];
    if (
      !item?.isPreview ||
      playlist !== player.currentPlaylistId ||
      entryIdOf(player.displayedTrack) !== entryId ||
      (player.streamed?.url ?? "") !== failedUrl
    ) {
      return null;
    }
    const failed = player.casting
      ? knownPreviewSource(item)
      : failedUrl && (isClipUrl(failedUrl) ? "clip" : "full");
    const heard = currentPosition() >= PREVIEW_HEARD_SECONDS;
    notePlayer(
      `preview failed entry=${entryId} source=${failed || "none"} heard=${heard} plays=${player.wantsPlay}`,
    );
    if (!failed || heard) return item;
    const left = rejectPreviewSource(item, failed);
    // A Cast device keeps the URL it was given for the song it's on.
    if (left !== "clip" || player.casting) return item;
    const skipped = [...player.skippedForSource];
    await rebuildQueue({ position: 0, duration: 0, plays: player.wantsPlay });
    // The run of failed songs goes on in the new playlist.
    for (const skippedKey of skipped) {
      const entry = skippedKey.slice(`${playlist}:`.length);
      player.skippedForSource.add(`${player.currentPlaylistId}:${entry}`);
    }
    return null;
  })
    .then((item) => {
      if (!item) return;
      return moveOnFrom(
        item,
        () => player.lastTrackChange.count === moves,
        player.wantsPlay,
      );
    })
    .catch(() => {})
    .finally(() => failingPreviews.delete(key));
}

/**
 * Carries the current preview over to the Library's copy of its song, from the
 * same place and under the same queue id. A Cast device plays its preview out.
 */
export function playOwnedCopy(
  entryId: string,
  owned: LibraryQueueTrack,
): Promise<void> {
  return inTurn(async () => {
    const shown = player.displayedTrack;
    const item = player.queueOrder[entryIndex(entryId)];
    if (
      !item?.isPreview ||
      !shown ||
      queueEntryId(shown) !== entryId ||
      !player.currentPlaylistId ||
      player.casting ||
      remoteRoute()
    ) {
      return;
    }
    const file = queueTrackToPlayerTrack(owned, item.artwork);
    if (!file) return;
    const copy: PlayerTrack = {
      ...file,
      queueId: entryId,
      recordHistory: item.recordHistory,
      autoplay: item.autoplay,
      added: item.added,
    };
    // A clip is cut from somewhere inside the song.
    const position = shown.isClip ? 0 : currentPosition();
    notePlayer(
      `preview now in the Library entry=${entryId} at=${Math.floor(position)}s`,
    );
    mapQueuedTracks((queued) =>
      queueEntryId(queued) === entryId ? copy : queued,
    );
    await rebuildQueue({
      position,
      duration: copy.duration,
      plays: player.wantsPlay,
    });
    persistQueue(position);
  });
}

/**
 * Returns false, without touching the queue, when the start track can't play:
 * the phone is offline and the track isn't saved.
 */
export async function playQueueFrom(
  items: PlayerTrack[],
  startId: string,
  context: PlayerAlbumContext,
  { shuffle }: PlayOptions = {},
): Promise<boolean> {
  const remote = remoteRoute();
  if (remote) {
    if (!items.some((item) => item.id === startId)) return false;
    if (context.playlistId) void recordPlaylistPlay(context.playlistId);
    return remote.play(items, startId, context, shuffle);
  }
  const playable = playableNow(items);
  if (!playable.some((item) => item.id === startId)) return false;
  player.queueClaims++;
  // Now, while the account that started it is still open: one removed while
  // the engine loads must not get the play written back.
  if (context.playlistId) void recordPlaylistPlay(context.playlistId);
  await inTurn(() => {
    setShuffleFor(shuffle);
    return replaceAndPlay(playable, startId, context);
  });
  if (player.shuffleOn) refillFromSongList();
  return true;
}

export type { RadioStart } from "@/lib/player/radio";

/**
 * A first track plays at once and the station follows; without one nothing
 * changes until Aurral answers, and a later tap wins. Resolves "offline" or
 * "empty" (even with the track playing); rejects when the request fails.
 */
export async function startRadio(
  station: RadioStation,
  first: PlayerTrack | null = null,
): Promise<RadioStart> {
  const remote = remoteRoute();
  if (remote) return remote.startRadio(station, first);
  if (isOffline()) return "offline";
  const claim = ++player.queueClaims;
  if (first) {
    const answer = getLibraryRadio(station.seed, radioExclude([first]));
    // Awaited below, once the track plays; until then a failure must not
    // count as unhandled.
    answer.catch(() => {});
    const playlistId = await inTurn(async () => {
      const context = radioContext(station, first);
      await replaceAndPlay([first], first.id, context, station);
      // The first batch is already on its way.
      player.lastTopUpKey = topUpKey();
      return player.currentPlaylistId;
    });
    const key = player.lastTopUpKey;
    let tracks: LibraryQueueTrack[];
    try {
      tracks = await answer;
    } catch (error) {
      // The station asks again at the next resume or track change.
      if (player.lastTopUpKey === key) player.lastTopUpKey = null;
      throw error;
    }
    if (tracks.length === 0) return "empty";
    if (playlistId) await appendRadioTracks(tracks, playlistId, false);
    return "started";
  }

  const items = queueTracksToPlayerTracks(await getLibraryRadio(station.seed));
  if (items.length === 0) return "empty";
  await inTurn(async () => {
    if (claim !== player.queueClaims) return;
    await replaceAndPlay(items, items[0].id, radioContext(station), station);
  });
  return "started";
}

const TOP_UP_TRACKS_LEFT = 2;
/** Autoplay builds on the last few tracks played, as the web's does. */
const AUTOPLAY_SEED_TRACKS = 5;

function topUpKey(): string {
  return `${player.currentPlaylistId}:${entryIdOf(player.displayedTrack)}:${player.queueOrder.length}`;
}

/**
 * Ask for more as the queue runs low: a station's next batch, or Autoplay's
 * once the listener's own tracks are on their last. Only while playing and not
 * under repeat; a failure is asked again at the next track change, resume or
 * reconnect.
 */
function topUpQueue(): void {
  const playlistId = player.currentPlaylistId;
  const current = player.displayedTrack;
  if (!playlistId || !current || !player.queueAlbumContext) return;
  if (player.repeatMode !== "off" || isOffline()) return;
  const playing =
    player.playbackState === "playing" || player.playbackState === "buffering";
  if (!playing) return;

  const index = entryIndex(queueEntryId(current));
  if (index < 0) return;
  const upcoming = player.queueOrder.slice(index + 1);
  if (upcoming.length > TOP_UP_TRACKS_LEFT) return;
  const station = player.queueStation;
  const autoplay =
    !station &&
    getPlaybackSettings().autoplay &&
    upcoming.every((item) => item.autoplay);
  if (!station && !autoplay) return;

  const key = topUpKey();
  if (key === player.lastTopUpKey) return;
  player.lastTopUpKey = key;

  const played = player.queueOrder
    .slice(Math.max(0, index - AUTOPLAY_SEED_TRACKS + 1), index + 1)
    .filter((item) => !item.isPreview)
    .reverse();
  const seed = station?.seed ?? radioSeedFor(played);
  if (!hasRadioSeed(seed)) return;
  getLibraryRadio(
    seed,
    radioExclude([...player.queueOrder, ...player.removedFromQueue]),
  ).then(
    (tracks) => void appendRadioTracks(tracks, playlistId, autoplay),
    () => {
      if (player.lastTopUpKey === key) player.lastTopUpKey = null;
    },
  );
}

/**
 * Append a batch to the queue it was asked for. Batches are asked for only
 * while playing, so a queue that ended while Aurral answered carries on into
 * them.
 */
function appendRadioTracks(
  tracks: LibraryQueueTrack[],
  playlistId: string,
  autoplay: boolean,
): Promise<void> {
  return inTurn(async () => {
    if (playlistId !== player.currentPlaylistId) return;
    const isStillWanted = autoplay
      ? !player.queueStation && getPlaybackSettings().autoplay
      : player.queueStation !== null;
    if (!isStillWanted) return;
    const items = withoutQueuedIds(queueTracksToPlayerTracks(tracks), [
      ...player.queueOrder,
      ...player.removedFromQueue,
    ]).map((item) => (autoplay ? { ...item, autoplay: true } : item));
    if (items.length === 0) {
      topUpWithCleared();
      return;
    }

    const ranOut = player.endedAtQueueEnd;
    await PlayerQueue.addTracksToPlaylist(playlistId, items.map(toEngineTrack));
    player.queueOrder = [...player.queueOrder, ...items];
    player.originalOrder = [...player.originalOrder, ...items];
    refreshQueueSnapshot();
    if (ranOut && !player.stoppedToSleep) {
      player.endedAtQueueEnd = false;
      player.pendingRestoreSeek = null;
      resetProgress();
      setDisplayedTrack(shownTrack(items[0]));
      await TrackPlayer.playSong(queueEntryId(items[0]), playlistId);
      await TrackPlayer.play();
    }
  });
}

/**
 * With nothing else left to queue, as once the whole Library was cleared, the
 * cleared tracks may come back rather than the music end.
 */
function topUpWithCleared(): void {
  const removed = player.removedFromQueue.filter((item) => !item.cleared);
  if (removed.length === player.removedFromQueue.length) return;
  player.removedFromQueue = removed;
  player.lastTopUpKey = null;
  topUpQueue();
}

/** Turning Autoplay off takes back the tracks it queued and hasn't played. */
function dropAutoplayTracks(): void {
  void inTurn(async () => {
    const playlistId = player.currentPlaylistId;
    if (!playlistId) return;
    const currentIndex = entryIndex(entryIdOf(player.displayedTrack));
    const dropped = new Set(
      player.queueOrder
        .filter((item, index) => item.autoplay && index > currentIndex)
        .map(queueEntryId),
    );
    if (dropped.size === 0) return;
    await PlayerQueue.removeTracksFromPlaylist(playlistId, [...dropped]);
    player.queueOrder = player.queueOrder.filter(
      (item) => !dropped.has(queueEntryId(item)),
    );
    player.originalOrder = player.originalOrder.filter(
      (item) => !dropped.has(queueEntryId(item)),
    );
    // Back at a length it already asked at; turned on again, it must ask again.
    player.lastTopUpKey = null;
    refreshQueueSnapshot();
  });
}

/**
 * With no connection only saved tracks can play, so the rest stay out of a new
 * queue rather than fail one at a time.
 */
function playableNow(items: PlayerTrack[]): PlayerTrack[] {
  return isOffline() ? items.filter((item) => canPlayNow(item.id)) : items;
}

/** A queue entry that would only fail now: offline, and its song not saved. */
function isUnplayableNow(entryId: string): boolean {
  const item = player.queueOrder[entryIndex(entryId)];
  return item !== undefined && !canPlayNow(item.id);
}

/**
 * A flow or playlist can hold many albums, and it starts playing before they've
 * all been looked up.
 *
 * Chained on the play queue so it can't land on a queue being rebuilt. A cover
 * for an album that's no longer queued does nothing.
 */
export function setQueuedAlbumCovers(
  covers: Map<string, string>,
): Promise<void> {
  return inTurn(async () => {
    // Given to each copy as it is, so the track shown keeps the format it
    // plays in: a converted one shows its file's, not the queue's.
    const withCover = (item: PlayerTrack): PlayerTrack => {
      const artwork =
        !item.artwork && item.albumMbid ? covers.get(item.albumMbid) : null;
      return artwork ? { ...item, artwork } : item;
    };
    const updates = player.queueOrder
      .map(withCover)
      .filter((item, index) => item !== player.queueOrder[index]);
    if (updates.length === 0) return;

    mapQueuedTracks(withCover);
    // The URLs are unchanged, so the engine treats this as a metadata edit: the
    // playing track carries on, and the lock screen picks up its new image.
    await TrackPlayer.updateTracks(updates.map(heldEngineTrack));
  });
}

function mapQueuedTracks(update: (item: PlayerTrack) => PlayerTrack): void {
  player.queueOrder = player.queueOrder.map(update);
  player.originalOrder = player.originalOrder.map(update);
  if (player.currentEventTrack)
    player.currentEventTrack = update(player.currentEventTrack);
  refreshQueueSnapshot();
  if (player.displayedTrack) setDisplayedTrack(update(player.displayedTrack));
}

export function pause(): Promise<void> {
  const remote = remoteRoute();
  if (remote) return remote.pause();
  listenerPauseListeners.emit();
  return pauseHere();
}

/** Pause the phone's own player, even while it controls another device. */
export async function pauseHere(): Promise<void> {
  player.wantsPlay = false;
  await TrackPlayer.pause();
  persistQueue();
}

export function resume(): Promise<void> {
  const remote = remoteRoute();
  if (remote) return remote.resume();
  return resumeHere();
}

async function resumeHere(): Promise<void> {
  player.wantsPlay = true;
  // Offline, a restored or stopped track that isn't saved can't resume; the
  // next saved one plays instead.
  if (
    player.displayedTrack &&
    isUnplayableNow(queueEntryId(player.displayedTrack))
  ) {
    skipUnplayable(queueEntryId(player.displayedTrack), 1, true);
    return;
  }
  // The engine loads a restored track after the restore asks it to seek, so
  // the position is asked for once more, now that the track is ready.
  // A track still waiting for its source drops the seek, so it's sent again
  // once the track plays.
  const restored = player.pendingRestoreSeek;
  const waiting = restored && player.queueOrder[entryIndex(restored.trackId)];
  player.pendingRestoreSeek =
    restored && waiting && waitsForSource(waiting)
      ? { ...restored, resumesPlaying: true }
      : null;
  if (restored) {
    await TrackPlayer.seek(restored.position);
  }
  await TrackPlayer.play();
  // The engine asks for a source only when it moves onto a track, so one
  // left waiting, as at the end of the queue, is asked for here.
  const current =
    player.displayedTrack &&
    player.queueOrder[entryIndex(queueEntryId(player.displayedTrack))];
  if (!current) return;
  if (waitsForSource(current)) {
    askForSource(current);
  } else if (
    // The play restarts a stream given up on, so it's converting again.
    player.skippedForSource.delete(
      `${player.currentPlaylistId}:${queueEntryId(current)}`,
    )
  ) {
    showSourceOf(heldEngineTrack(current));
  }
  followEngineState();
}

/**
 * One control for a play/pause button. Pause when playing; resume when
 * paused mid-track. After the queue plays out, resume would produce
 * silence — play the track the player shows again instead, from where it's
 * shown.
 */
export function togglePlayback(): Promise<void> {
  const remote = remoteRoute();
  if (remote) return remote.togglePlayback();
  if (
    player.playbackState === "playing" ||
    player.playbackState === "buffering"
  ) {
    listenerPauseListeners.emit();
    return pauseHere();
  }
  if (player.endedAtQueueEnd && player.displayedTrack) {
    return playQueueItemHere(
      queueEntryId(player.displayedTrack),
      currentPosition(),
    );
  }
  return resumeHere();
}

export type PlaybackHold = {
  /** Settles once the engine has paused. */
  paused: Promise<void>;
  /** Lets playback start again. Calls after the first do nothing. */
  release: () => void;
};

/**
 * Pause playback until released. A play that starts meanwhile, as from the
 * lock screen or a headset, is paused again once the engine reports it.
 */
export function holdPlayback(): PlaybackHold {
  wireEngineEvents();
  player.playbackHoldCount++;
  let paused = Promise.resolve();
  if (isPlaybackActive()) {
    player.claimPausedByHold = player.queueClaims;
    paused = pauseHere().catch(() => {});
  }
  let released = false;
  return {
    paused,
    release() {
      if (released) return;
      released = true;
      player.playbackHoldCount--;
    },
  };
}

/**
 * Play on from where a hold paused playback. Does nothing while a hold
 * remains, when no hold paused it, or when something has played since.
 */
export async function resumeAfterHold(): Promise<void> {
  const claim = player.claimPausedByHold;
  if (player.playbackHoldCount > 0 || claim === null) return;
  player.claimPausedByHold = null;
  if (claim !== player.queueClaims || isPlaybackActive()) return;
  await resumeHere();
}

export function next(): Promise<void> {
  const remote = remoteRoute();
  if (remote) return remote.next();
  return nextHere();
}

async function nextHere(): Promise<void> {
  // Past a clip in the queue's place is the queue, playing on if it played.
  if (player.standIn)
    return putQueueBack(player.standIn.clipId, isPlaybackActive());
  // A Cast device that played the queue out holds nothing to skip within.
  if (player.casting && player.endedAtQueueEnd) {
    const after = player.displayedTrack && trackAfter(player.displayedTrack);
    return after ? playQueueItemHere(queueEntryId(after)) : undefined;
  }
  player.pendingRestoreSeek = null;
  await TrackPlayer.skipToNext();
}

/** Move playback to a position, in seconds, within the current track. */
export function seekTo(positionSeconds: number): Promise<void> {
  const remote = remoteRoute();
  if (remote) return remote.seekTo(positionSeconds);
  return seekHere(positionSeconds);
}

async function seekHere(positionSeconds: number): Promise<void> {
  // A queue that played out has nothing on the engine to seek, so the
  // position waits here for the tap on play.
  if (player.endedAtQueueEnd) {
    setProgress(positionSeconds, player.progressSnapshot.duration);
    persistQueue(positionSeconds);
    return;
  }
  // A track still waiting for its source drops the seek, so the position
  // waits with it, and a restored track stays held for a tap on play.
  const current =
    player.displayedTrack &&
    player.queueOrder[entryIndex(queueEntryId(player.displayedTrack))];
  const entry = current && queueEntryId(current);
  player.pendingRestoreSeek =
    current && entry && waitsForSource(current)
      ? {
          trackId: entry,
          position: positionSeconds,
          duration: player.progressSnapshot.duration,
          resumesPlaying:
            player.pendingRestoreSeek?.trackId === entry
              ? player.pendingRestoreSeek.resumesPlaying
              : true,
        }
      : null;
  await TrackPlayer.seek(positionSeconds);
  persistQueue(positionSeconds);
}

/**
 * Jump to a queued track, by its queueEntryId, without rebuilding the queue.
 * The listener's own queue still plays next after a jump past it; a jump
 * within it passes over the tracks before.
 * Chained on the play queue for the same reason plays are: a jump inside a
 * playlist that a pending play is about to delete would land on the wrong
 * one.
 * `from` starts it that many seconds in, as a new play.
 */
export function playQueueItem(id: string, from = 0): Promise<void> {
  const remote = remoteRoute();
  if (remote) return remote.playQueueItem(id);
  return playQueueItemHere(id, from);
}

function playQueueItemHere(id: string, from = 0): Promise<void> {
  return inTurn(async () => {
    if (!player.currentPlaylistId) return;
    await bringAddedAfter(id, addedPassedOver(id), player.currentPlaylistId);
    player.wantsPlay = true;
    player.endedAtQueueEnd = false;
    const jumpTo = player.queueOrder[entryIndex(id)];
    const partway = from > 0 && jumpTo !== undefined;
    if (partway) {
      // Shown from there through the track change, and sent again with the
      // first report if the engine drops the seek, as it does for a track
      // still waiting for its source. The engine's length is the truer one,
      // when it's for this track.
      const duration =
        entryIdOf(player.displayedTrack) === id
          ? player.progressSnapshot.duration
          : jumpTo.duration;
      player.pendingRestoreSeek = {
        trackId: id,
        position: from,
        duration,
        resumesPlaying: true,
        newPlay: true,
      };
      player.lastProgress = null;
      setProgress(from, duration);
    } else {
      player.pendingRestoreSeek = null;
      resetProgress();
    }
    setDisplayedTrack(jumpTo ? shownTrack(jumpTo) : null);
    // The track shown may be the one starting over.
    levelFromTheTop();
    await TrackPlayer.playSong(id, player.currentPlaylistId);
    if (partway) await TrackPlayer.seek(from);
    await TrackPlayer.play();
  });
}

/**
 * The listener's own queue, if a move to `id` from outside it skips playable
 * tracks of it. The player itself only skips tracks that can't play now.
 */
function addedPassedOver(id: string): PlayerTrack[] {
  const target = entryIndex(id);
  if (target < 0 || player.queueOrder[target].added) return [];
  const waiting = addedAfter(
    player.queueOrder,
    entryIdOf(player.displayedTrack),
  );
  const passesOver = waiting.some(
    (item) =>
      entryIndex(queueEntryId(item)) < target &&
      !isUnplayableNow(queueEntryId(item)),
  );
  return passesOver ? waiting : [];
}

/**
 * Move `waiting` to right after the entry `id`. Not by reordering, which the
 * engine applies late: a playSong right behind it could start the wrong track.
 */
async function bringAddedAfter(
  id: string,
  waiting: PlayerTrack[],
  playlistId: string,
): Promise<void> {
  if (waiting.length === 0) return;
  await PlayerQueue.removeTracksFromPlaylist(
    playlistId,
    waiting.map(queueEntryId),
  );
  const order = withAddedNext(player.queueOrder, id, waiting);
  await PlayerQueue.addTracksToPlaylist(
    playlistId,
    waiting.map(toEngineTrack),
    insertIndexAfter(order, id),
  );
  player.queueOrder = order;
  player.originalOrder = withAddedNext(player.originalOrder, id, waiting);
}

/** CarPlay's Up Next jumps inside the engine, without playQueueItem. */
function bringAddedAfterEngineJump(id: string, waiting: PlayerTrack[]): void {
  if (waiting.length === 0) return;
  void inTurn(async () => {
    if (!player.currentPlaylistId || entryIdOf(player.displayedTrack) !== id)
      return;
    await bringAddedAfter(id, waiting, player.currentPlaylistId);
    refreshQueueSnapshot();
  });
}

/**
 * The queue's own item behind a track the player shows. The shown track names
 * the format it plays in, such as a conversion's, and the queue's names the
 * file's. The track itself when the queue doesn't hold it.
 */
export function queuedTrack(shown: PlayerTrack): PlayerTrack {
  return player.queueOrder[entryIndex(entryIdOf(shown))] ?? shown;
}

/**
 * Add tracks to the end of the listener's own queue, which plays before the
 * rest of the album or playlist. Returns how many were queued; zero means no
 * track was playable. A song already queued, the playing one included, goes in
 * again as a copy. With nothing queued — or with only a preview clip in the
 * engine — the tracks start playing instead, as a fresh play.
 */
export function addToQueue(
  tracks: Track[],
  album: PlayerAlbumContext,
): Promise<number> {
  return editQueue(() => toPlayerTracks(tracks, album), album, "end");
}

/**
 * Add tracks to the top of the listener's own queue, so they play next. Same
 * copies, return value and empty-queue behavior as addToQueue.
 */
export function playNextInQueue(
  tracks: Track[],
  album: PlayerAlbumContext,
): Promise<number> {
  return editQueue(() => toPlayerTracks(tracks, album), album, "afterCurrent");
}

/**
 * addToQueue for tracks already in the player's shape, such as songs saved
 * on the phone, which have no library track to start from.
 */
export function addItemsToQueue(
  items: PlayerTrack[],
  album: PlayerAlbumContext,
): Promise<number> {
  return editQueue(() => items, album, "end");
}

/** playNextInQueue for tracks already in the player's shape. */
export function playItemsNext(
  items: PlayerTrack[],
  album: PlayerAlbumContext,
): Promise<number> {
  return editQueue(() => items, album, "afterCurrent");
}

function toPlayerTracks(
  tracks: Track[],
  album: PlayerAlbumContext,
): PlayerTrack[] {
  return tracks
    .map((track) => toPlayerTrack(track, album))
    .filter((item): item is PlayerTrack => item !== null);
}

/**
 * The one queue-mutation path behind addToQueue, playNextInQueue and their
 * item forms.
 * Chained on the play queue for the same reason plays are: an insert into a
 * playlist that a pending play is about to delete would land on the wrong
 * one.
 *
 * The engine mirrors the insert into live playback on both platforms.
 * queueAlbumContext stays the album the queue started from — each track
 * carries its own title, artist, album, and artwork, so the mini player and
 * the lock screen stay honest in a mixed-album queue. A queue that already
 * played out stays stopped; the next tap on "next" walks into the new
 * tracks.
 */
function editQueue(
  // Built when the edit runs, so the URLs carry the token of that moment.
  toItems: () => PlayerTrack[],
  album: PlayerAlbumContext,
  position: "afterCurrent" | "end",
): Promise<number> {
  const remote = remoteRoute();
  if (remote) {
    return remote.queue(toItems(), album, position === "end" ? "end" : "next");
  }
  return inTurn(async (): Promise<number> => {
    const playable = playableNow(toItems());
    if (playable.length === 0) return 0;

    // No library queue to extend: a clip queue has no album context, and it
    // must not survive behind real tracks.
    if (
      player.queueOrder.length === 0 ||
      !player.currentPlaylistId ||
      player.queueAlbumContext === null
    ) {
      player.queueClaims++;
      return replaceAndPlay(playable, playable[0].id, album);
    }

    const items = asQueueEntries(playable, player.queueOrder).map((item) =>
      inSection(item, "added"),
    );
    const currentId = entryIdOf(player.displayedTrack);
    const findInsertIndex =
      position === "end" ? addedEndIndex : insertIndexAfter;
    const insertAt = findInsertIndex(player.queueOrder, currentId);
    const engineItems = items.map(toEngineTrack);
    if (insertAt === player.queueOrder.length) {
      await PlayerQueue.addTracksToPlaylist(
        player.currentPlaylistId,
        engineItems,
      );
    } else {
      await PlayerQueue.addTracksToPlaylist(
        player.currentPlaylistId,
        engineItems,
        insertAt,
      );
    }
    player.queueOrder = insertedAt(player.queueOrder, items, insertAt);
    // After the same track, so unshuffle carries on from there.
    player.originalOrder = insertedAt(
      player.originalOrder,
      items,
      findInsertIndex(player.originalOrder, currentId),
    );
    refreshQueueSnapshot();
    return items.length;
  });
}

/**
 * Drop a deleted Library song from the queue. Playing, it gives way to the next
 * track, or at the end to the one before, paused; alone, it clears the queue.
 */
export function removeLibraryTrackFromQueue(
  libraryTrackId: string,
): Promise<void> {
  return inTurn(async () => {
    const playlistId = player.currentPlaylistId;
    if (!playlistId) return;
    const gone = new Set(
      player.queueOrder
        .filter(
          (item) =>
            libraryIdsOf(item.streamPath)?.libraryTrackId === libraryTrackId,
        )
        .map(queueEntryId),
    );
    if (gone.size === 0) return;
    await dropEntries(playlistId, gone);
  });
}

/**
 * Take songs out by queue id; one playing by then gives way as a deleted song
 * does. This queue's station and Autoplay won't queue them again.
 */
export function removeFromQueue(entryIds: readonly string[]): Promise<void> {
  const remote = remoteRoute();
  if (remote) return remote.removeFromQueue(entryIds);
  return inTurn(async () => {
    const playlistId = player.currentPlaylistId;
    if (!playlistId) return;
    const picked = new Set(entryIds);
    const removed = player.queueOrder.filter((item) =>
      picked.has(queueEntryId(item)),
    );
    if (removed.length === 0) return;
    player.removedFromQueue = [...player.removedFromQueue, ...removed];
    await dropEntries(playlistId, new Set(removed.map(queueEntryId)));
    // Shorter, the queue may be low enough to ask for more, even at a length
    // it already asked at.
    player.lastTopUpKey = null;
    topUpQueue();
  });
}

/**
 * Take a section's songs out by queue id, except one playing by then. Clearing
 * the source ends its station or song list, which would only refill it.
 */
export function clearFromQueue(
  entryIds: readonly string[],
  section: "added" | "source",
): Promise<void> {
  const remote = remoteRoute();
  if (remote) return remote.clearFromQueue(entryIds, section);
  return inTurn(async () => {
    const playlistId = player.currentPlaylistId;
    if (!playlistId) return;
    const picked = new Set(entryIds);
    const cleared = player.queueOrder
      .slice(entryIndex(entryIdOf(player.displayedTrack)) + 1)
      .filter((item) => picked.has(queueEntryId(item)));
    if (cleared.length === 0) return;
    if (section === "source") {
      player.queueStation = null;
      if (player.queueAlbumContext?.songList) {
        player.queueAlbumContext = {
          ...player.queueAlbumContext,
          songList: null,
        };
      }
    }
    player.removedFromQueue = [
      ...player.removedFromQueue,
      ...cleared.map((item) => ({ ...item, cleared: true as const })),
    ];
    await dropEntries(playlistId, new Set(cleared.map(queueEntryId)));
    player.lastTopUpKey = null;
    topUpQueue();
  });
}

/**
 * Move an upcoming song to just before `beforeId`, or to the end for null, as
 * one of `section`'s; a song or place no longer upcoming is left alone. Under
 * shuffle, a move within the album or playlist lasts until unshuffle.
 */
export function moveInQueue(
  entryId: string,
  beforeId: string | null,
  section: QueueSection,
): Promise<void> {
  const remote = remoteRoute();
  if (remote) return remote.moveInQueue(entryId, beforeId, section);
  return inTurn(async () => {
    const playlistId = player.currentPlaylistId;
    if (!playlistId) return;
    const currentId = entryIdOf(player.displayedTrack);
    const currentIndex = entryIndex(currentId);
    const from = entryIndex(entryId);
    if (from <= currentIndex) return;
    if (beforeId !== null && entryIndex(beforeId) <= currentIndex) return;
    const moved = movedBefore(player.queueOrder, entryId, beforeId, section);
    const to = moved.findIndex((item) => queueEntryId(item) === entryId);
    // Same place, same section: inSection hands back the entry itself.
    if (to === from && moved[to] === player.queueOrder[from]) return;

    if (to !== from) {
      await PlayerQueue.reorderTrackInPlaylist(playlistId, entryId, to);
    }
    const toAutoplay =
      section === "autoplay" && !player.queueOrder[from].autoplay;
    player.queueOrder = moved;
    player.originalOrder = player.shuffleOn
      ? movedAcrossSections(player.originalOrder, entryId, section, currentId)
      : movedBefore(player.originalOrder, entryId, beforeId, section);
    refreshQueueSnapshot();
    // With the listener's last song gone to Autoplay's side, Autoplay may be
    // due its next batch.
    if (toAutoplay) {
      player.lastTopUpKey = null;
      topUpQueue();
    }
  });
}

/**
 * The playing entry gives way to the next track, or at the end to the one
 * before, paused; with none left, the queue clears.
 */
async function dropEntries(
  playlistId: string,
  gone: ReadonlySet<string>,
): Promise<void> {
  const kept = player.queueOrder.filter(
    (item) => !gone.has(queueEntryId(item)),
  );
  if (kept.length === 0) {
    await emptyQueue(playlistId);
    return;
  }

  const current = player.displayedTrack;
  const currentId = entryIdOf(current);
  const currentGone = currentId !== null && gone.has(currentId);
  const after = currentGone ? keptNeighbor(currentId, gone, 1) : null;
  const target = currentGone
    ? (after ?? keptNeighbor(currentId, gone, -1))
    : null;
  const play = after !== null && isPlaybackActive();
  // Out of the queue before the engine hears of it, so an engine call that
  // fails can't leave the song queued, or saved to come back next launch.
  player.queueOrder = kept;
  player.originalOrder = player.originalOrder.filter(
    (item) => !gone.has(queueEntryId(item)),
  );
  if (currentGone) {
    player.endedAtQueueEnd = false;
    player.pendingRestoreSeek = null;
    resetProgress();
    setDisplayedTrack(target && shownTrack(target));
  } else {
    refreshQueueSnapshot();
  }
  if (target) {
    // Paused first, so the track before doesn't sound as it loads.
    if (!play) await TrackPlayer.pause();
    await TrackPlayer.playSong(queueEntryId(target), playlistId);
    if (play) await TrackPlayer.play();
  }
  await PlayerQueue.removeTracksFromPlaylist(playlistId, [...gone]);
}

/** The queue goes, in the engine and in storage, and nothing plays. */
async function emptyQueue(playlistId: string): Promise<void> {
  // As in forgetQueue: a station's first batch, or a transcode of a removed
  // file, must not land on the cleared queue.
  player.queueClaims++;
  cancelTranscodes();
  clearQueueState();
  try {
    await TrackPlayer.pause();
  } catch {}
  await PlayerQueue.deletePlaylist(playlistId).catch(() => {});
  player.currentPlaylistId = null;
  player.lastSave = player.lastSave.then(clearSavedQueue).catch(() => {});
}

/**
 * Stop and empty the phone's queue, as once it has moved to another player.
 * Shuffle and repeat stay as they are.
 */
export function clearQueueHere(): Promise<void> {
  return inTurn(async () => {
    const playlistId = player.currentPlaylistId;
    if (playlistId) await emptyQueue(playlistId);
    else if (player.queueOrder.length > 0) clearQueueState();
  });
}

/**
 * Put the upcoming songs in the order of `entryIds`, which must name each once.
 * The listener's own queue stays first and Autoplay last: a song moved out of
 * either joins the rest. False when the ids don't match what's upcoming.
 */
export function reorderUpcomingHere(
  entryIds: readonly string[],
): Promise<boolean> {
  return inTurn(async () => {
    const playlistId = player.currentPlaylistId;
    if (!playlistId) return false;
    const currentIndex = entryIndex(entryIdOf(player.displayedTrack));
    const upcoming = player.queueOrder.slice(currentIndex + 1);
    const byId = new Map(upcoming.map((item) => [queueEntryId(item), item]));
    const ordered = entryIds.flatMap((id) => {
      const item = byId.get(id);
      byId.delete(id);
      return item ? [item] : [];
    });
    if (ordered.length !== upcoming.length) return false;
    const firstOther = ordered.findIndex((item) => !item.added);
    const lastOther = ordered.findLastIndex((item) => !item.autoplay);
    const sorted = ordered.map((item, index) =>
      (item.added && firstOther >= 0 && index > firstOther) ||
      (item.autoplay && index < lastOther)
        ? inSection(item, "source")
        : item,
    );
    const changed = new Map(
      sorted.flatMap((item, index) =>
        item === ordered[index] ? [] : [[queueEntryId(item), item] as const],
      ),
    );
    await applyOrder(playlistId, [
      ...player.queueOrder.slice(0, currentIndex + 1),
      ...sorted,
    ]);
    player.originalOrder = player.shuffleOn
      ? player.originalOrder.map(
          (item) => changed.get(queueEntryId(item)) ?? item,
        )
      : player.queueOrder;
    refreshQueueSnapshot();
    return true;
  });
}

/**
 * Bring back upcoming songs a clear took, right after the playing one, with
 * the station the clear ended.
 */
export function restoreUpcomingHere(
  items: readonly PlayerTrack[],
  station: RadioStation | null,
): Promise<void> {
  return inTurn(async () => {
    const playlistId = player.currentPlaylistId;
    if (!playlistId) return;
    const back = items
      .filter((item) => entryIndex(queueEntryId(item)) < 0)
      .map(withCurrentToken);
    if (back.length === 0) return;
    const currentId = entryIdOf(player.displayedTrack);
    const at = insertIndexAfter(player.queueOrder, currentId);
    const engineItems = back.map(toEngineTrack);
    if (at === player.queueOrder.length) {
      await PlayerQueue.addTracksToPlaylist(playlistId, engineItems);
    } else {
      await PlayerQueue.addTracksToPlaylist(playlistId, engineItems, at);
    }
    player.queueOrder = insertedAt(player.queueOrder, back, at);
    player.originalOrder = insertedAt(
      player.originalOrder,
      back,
      insertIndexAfter(player.originalOrder, currentId),
    );
    const returned = new Set(back.map(queueEntryId));
    player.removedFromQueue = player.removedFromQueue.filter(
      (item) => !returned.has(queueEntryId(item)),
    );
    if (station && !player.queueStation) player.queueStation = station;
    refreshQueueSnapshot();
  });
}

/** A queue another Aurral player moved to this phone. */
export type MovedQueue = {
  /** In play order. */
  items: PlayerTrack[];
  /** The same entries before any shuffle. */
  original: PlayerTrack[];
  currentIndex: number;
  position: number;
  shuffle: boolean;
  repeat: RepeatMode;
  album: PlayerAlbumContext;
  station: RadioStation | null;
  play: boolean;
};

/**
 * Play a queue another player moved here, from where it was, with its shuffle
 * and repeat. False when it has nothing to play.
 */
export function loadMovedQueue(moved: MovedQueue): Promise<boolean> {
  player.listenerPlays++;
  return inTurn(async () => {
    const current = moved.items[moved.currentIndex];
    if (!current) return false;
    await Promise.all([playbackSettingsReady(), networkKnown()]);
    let { items, original } = moved;
    // Settings' queue length keeps the current track and those after it.
    const limit = getPlaybackSettings().queueLimit;
    if (limit > 0 && items.length > limit) {
      items = items.slice(moved.currentIndex, moved.currentIndex + limit);
      const kept = new Set(items);
      original = original.filter((item) => kept.has(item));
    }
    readQueueQuality();
    await loadQueueAt({
      items,
      original,
      current,
      position: moved.position,
      duration: current.duration,
      album: moved.album,
      station: moved.station,
      shuffle: moved.shuffle,
      repeat: moved.repeat,
      play: moved.play,
    });
    persistQueue(moved.position);
    return true;
  });
}

/** The phone's own player as it stands, for the account's other players. */
export type PlayerHere = {
  /** In play order. */
  items: PlayerTrack[];
  original: PlayerTrack[];
  /** Where in `items` the current entry is, or -1. */
  currentIndex: number;
  playbackState: PlaybackState;
  /** Seconds. */
  position: number;
  duration: number;
  shuffle: boolean;
  repeat: RepeatMode;
  album: PlayerAlbumContext | null;
  station: RadioStation | null;
  /** Goes up with each change to the queue or its current entry. */
  revision: number;
};

export function playerHere(): PlayerHere {
  const currentId = entryIdOf(player.displayedTrack);
  // A restored queue waits for a tap at the place it was saved at.
  const held =
    player.pendingRestoreSeek?.trackId === currentId
      ? player.pendingRestoreSeek
      : null;
  return {
    items: player.queueOrder,
    original: player.originalOrder,
    currentIndex: entryIndex(currentId),
    playbackState: player.playbackState,
    position: held?.position ?? currentPosition(),
    duration:
      player.progressSnapshot.duration || player.displayedTrack?.duration || 0,
    shuffle: player.shuffleOn,
    repeat: player.repeatMode,
    album: player.queueAlbumContext,
    station: player.queueStation,
    revision: currentQueueRevision(),
  };
}

/**
 * The nearest queued track in the given direction that isn't in `skipped`.
 * Going forward with repeat all, it wraps around to the top.
 */
function keptNeighbor(
  fromId: string,
  skipped: ReadonlySet<string>,
  direction: 1 | -1,
): PlayerTrack | null {
  const count = player.queueOrder.length;
  const from = entryIndex(fromId);
  if (from < 0) return null;
  for (let step = 1; step < count; step++) {
    const index = from + step * direction;
    const wraps = direction === 1 && player.repeatMode === "all";
    if ((index < 0 || index >= count) && !wraps) return null;
    const item = player.queueOrder[index % count];
    if (!skipped.has(queueEntryId(item))) return item;
  }
  return null;
}

let engineEventsWired = false;

function setDisplayedTrack(track: PlayerTrack | null): void {
  if (track === player.displayedTrack) return;
  const moved = entryIdOf(track) !== entryIdOf(player.displayedTrack);
  player.displayedTrack = track;
  if (moved) {
    levelFromTheTop();
    setPlayingTrack(track?.id ?? null);
    releasePlayedAdded();
  }
  refreshQueueSnapshot();
  publishDisplayedTrack();
}

/**
 * An added track leaves the listener's own queue as it starts or is passed
 * over, but keeps its place for previous and repeat all.
 */
function releasePlayedAdded(): void {
  const played = new Set(
    player.queueOrder
      .slice(0, entryIndex(entryIdOf(player.displayedTrack)) + 1)
      .flatMap((item) => (item.added ? [queueEntryId(item)] : [])),
  );
  if (played.size === 0) return;
  const release = (item: PlayerTrack): PlayerTrack =>
    played.has(queueEntryId(item)) ? inSection(item, "source") : item;
  player.queueOrder = player.queueOrder.map(release);
  player.originalOrder = player.originalOrder.map(release);
}

function refreshQueueSnapshot(): void {
  publishQueue();
  followQueueToSleep();
  persistQueue();
  updatePrefetchWindow();
  levelCurrentAndNext();
  sendCastUrls();
  checkRestoredTracks();
}

function notifyModesChanged(): void {
  publishModes();
  followQueueToSleep();
  if (engineConfigureStarted()) showModesOnButtons();
  persistQueue();
  updatePrefetchWindow();
  levelCurrentAndNext();
  checkRestoredTracks();
}

/*
 * Saving and restoring the queue. A sound played in the queue's place isn't
 * saved: it has no path to build a URL from.
 */

/** Seconds of playback between position writes. Ticks arrive far faster. */
const POSITION_SAVE_INTERVAL_SECONDS = 5;

function persistQueue(position?: number, baseline = false): void {
  if (player.restoringQueue) return;
  const album = player.queueAlbumContext;
  if (!album || player.queueOrder.length === 0) return;

  const items = savedQueueTracks(player.queueOrder);
  if (items.length === 0) return;

  player.lastSavedPosition = position ?? currentPosition();
  const record: SavedQueue = {
    savedAt: Date.now(),
    items,
    originalIds: player.originalOrder.map(queueEntryId),
    currentId: entryIdOf(player.displayedTrack),
    positionSeconds: player.lastSavedPosition,
    durationSeconds: player.progressSnapshot.duration,
    album,
    shuffle: player.shuffleOn,
    repeat: player.repeatMode,
    station: player.queueStation,
  };
  player.lastSaved = { record, order: player.queueOrder };
  player.lastSave = player.lastSave
    .then(() => saveQueue(record))
    .catch(() => {});
  const saved = { queue: record, playing: isPlaybackActive(), baseline };
  queueSavedListeners.emit(saved);
}

/**
 * The position alone, for a tick: a long queue runs to hundreds of kilobytes.
 * A queue that isn't the one last saved is written whole.
 */
function persistPosition(position: number): void {
  if (player.restoringQueue) return;
  const last = player.lastSaved;
  if (
    last?.order !== player.queueOrder ||
    last.record.currentId !== entryIdOf(player.displayedTrack)
  ) {
    persistQueue(position);
    return;
  }

  player.lastSavedPosition = position;
  const record: SavedQueue = {
    ...last.record,
    positionSeconds: position,
    durationSeconds: player.progressSnapshot.duration,
  };
  player.lastSave = player.lastSave
    .then(() => savePosition(record))
    .catch(() => {});
  queueSavedListeners.emit({
    queue: record,
    playing: isPlaybackActive(),
    baseline: false,
  });
}

/** A new play saves and shows its position before the engine reports one. */
function resetProgress(): void {
  player.lastProgress = null;
  setProgress(0, 0);
}

/**
 * The queue played out, so the engine has nothing left of its last track to
 * play. The track stays on show, paused at its start, as in Apple Music: play
 * starts it again, from wherever a scrub moved it.
 */
function parkAtQueueEnd(): void {
  player.currentEventTrack = null;
  player.lastProgress = null;
  player.endedAtQueueEnd = true;
  player.pendingRestoreSeek = null;
  setProgress(0, player.progressSnapshot.duration);
}

/**
 * Bring back the queue the last session left, paused where it stopped. Call
 * once at start, after the session token is in place — the stream URLs are
 * built from it — and before any play, since it first clears the playlists
 * the engine kept. Returns false when nothing comes back.
 *
 * Chained on the play queue for the same reason plays are: a pending play
 * would make "is anything playing" a stale answer.
 */
export function restoreSavedQueue(): Promise<boolean> {
  const { signal } = player.restoreAbort;
  return inTurn(() => restoreNow(signal));
}

async function restoreNow(signal: AbortSignal): Promise<boolean> {
  if (signal.aborted || player.queueOrder.length > 0) return false;
  // Asked now, so the features a queue reads are known by its first play.
  if (!isOffline()) void fetchServerHealth().catch(() => {});

  // Nothing is queued, so every engine playlist is a leftover: an earlier
  // process's, or one a sign-out could not delete. This runs at every launch
  // and sign-in, before any play, so a launch with nothing to restore still
  // clears them.
  await deleteEnginePlaylists();

  const saved = await readSavedQueue();
  if (!saved) return false;

  // Offline, the tracks that aren't on the phone still come back, passed over
  // until the connection does.
  await Promise.all([
    savedLibraryReady(),
    audioCacheReady(),
    networkKnown(),
    playbackSettingsReady(),
  ]);
  const items = restorableTracks(saved);
  // With the account left, no track has a URL. Its queue isn't empty.
  if (signal.aborted) return false;
  readQueueQuality();
  if (items.length === 0) {
    await clearSavedQueue();
    return false;
  }

  // A record that names none of its tracks starts from the head.
  const current =
    items.find((item) => queueEntryId(item) === saved.currentId) ?? items[0];
  const resumed = queueEntryId(current) === saved.currentId;
  const position = resumed ? saved.positionSeconds : 0;

  await loadQueueAt({
    items,
    original: inSavedOrder(items, saved.originalIds),
    current,
    position,
    duration: resumed ? saved.durationSeconds : 0,
    album: saved.album,
    station: saved.station ?? null,
    shuffle: saved.shuffle,
    repeat: saved.repeat,
    play: false,
  });
  persistQueue(position, true);
  restoredCheck = { asked: new Set(), signal };
  checkRestoredTracks();
  return true;
}

/** More than the engine loads ahead, so a track that's gone leaves first. */
const RESTORED_CHECKED_AHEAD = 5;

type RestoredCheck = { asked: Set<string>; signal: AbortSignal };

/** The restored tracks the server was asked about. Null once it's no use. */
let restoredCheck: RestoredCheck | null = null;

/**
 * Take the restored tracks the server no longer has out of the queue: the
 * current one and the next few, then the others as the queue reaches them.
 * Asking about a long queue at once can use up the requests Aurral allows. A
 * track on the phone plays from its file, so the server isn't asked about it.
 * No answer says nothing about a track, and ends the check: the rest would
 * only hold connections other requests need.
 */
async function dropGoneTracks(): Promise<void> {
  const check = restoredCheck;
  if (!check || check.signal.aborted || isOffline()) return;
  const unasked = currentAndNext(RESTORED_CHECKED_AHEAD).filter((item) => {
    if (
      !item.restored ||
      item.isPreview ||
      check.asked.has(item.id) ||
      savedFilePath(item.id) !== null ||
      cachedFilePath(item.id) !== null
    ) {
      return false;
    }
    check.asked.add(item.id);
    return true;
  });
  if (unasked.length === 0) return;
  const answers = await Promise.all(
    unasked.map((item) => streamAnswer(item.url, check.signal)),
  );
  if (answers.includes("none") && restoredCheck === check) restoredCheck = null;
  const goneIds = new Set(
    unasked.flatMap((item, index) =>
      answers[index] === "gone" ? [item.id] : [],
    ),
  );
  if (goneIds.size === 0) return;
  await inTurn(async () => {
    const playlistId = player.currentPlaylistId;
    // Only restored ones: the listener may have started another queue since.
    const gone = player.queueOrder.filter(
      (item) => item.restored && goneIds.has(item.id),
    );
    if (check.signal.aborted || !playlistId || gone.length === 0) return;
    // Saved as the restore was: the listener didn't change the queue, so it
    // mustn't replace one another device left on the server.
    player.restoringQueue = true;
    try {
      await dropEntries(playlistId, new Set(gone.map(queueEntryId)));
    } finally {
      player.restoringQueue = false;
    }
    persistQueue(undefined, true);
  });
}

/** Not awaited: every play waits its turn, and the server can take minutes. */
function checkRestoredTracks(): void {
  void dropGoneTracks().catch(() => {});
}

/**
 * Replace the queue with one that starts partway through a track: paused
 * there, as a restore leaves it, or playing on from there.
 */
async function loadQueueAt(queue: QueueToLoad): Promise<void> {
  const { items, current, position, duration, play } = queue;
  notePlayer(
    `queue loaded items=${items.length} entry=${queueEntryId(current)} at=${Math.floor(position)}s plays=${play}`,
  );
  player.queueClaims++;
  player.standIn = null;
  // The repeat mode below puts the engine back in step.
  player.repeatHeldOff = false;
  player.restoringQueue = true;
  try {
    await configureEngine();
    // Cleared first, so a failure below can't leave the next play aiming at a
    // playlist that's gone.
    const previousPlaylistId = player.currentPlaylistId;
    player.currentPlaylistId = null;
    if (previousPlaylistId) {
      await PlayerQueue.deletePlaylist(previousPlaylistId);
    }
    const playlistId = await PlayerQueue.createPlaylist(PLAYLIST_NAME);
    player.currentPlaylistId = playlistId;
    player.skippedForSource.clear();
    player.queueOrder = items;
    player.originalOrder = queue.original;
    player.queueAlbumContext = queue.album;
    player.queueStation = queue.station;
    player.addedBeforeClip = [];
    player.removedFromQueue = [];
    player.lastTopUpKey = null;
    player.shuffleOn = queue.shuffle;
    player.repeatMode = queue.repeat;
    player.wantsPlay = play;
    player.endedAtQueueEnd = false;
    player.pendingRestoreSeek = {
      trackId: queueEntryId(current),
      position,
      duration,
      ...(play ? { resumesPlaying: true } : {}),
    };
    // A track cut off near its end must not read as finished.
    player.lastProgress = null;
    setProgress(position, duration);
    setDisplayedTrack(shownTrack(current));
    refreshQueueSnapshot();
    notifyModesChanged();

    const starting = startingEngineTrack(current);
    showSourceOf(starting);
    await PlayerQueue.addTracksToPlaylist(
      playlistId,
      items.map((item) => (item === current ? starting : toEngineTrack(item))),
    );
    // loadPlaylist readies the track without playing it.
    await PlayerQueue.loadPlaylist(playlistId, items.indexOf(current));
    // The engine keeps its mode from the last queue, which may differ.
    await TrackPlayer.setRepeatMode(ENGINE_REPEAT_MODE[player.repeatMode]);
    // A Cast device may still play this queue from before a relaunch, further
    // on. Where it doesn't, the tap on play sends the position.
    if (position > 0 && (play || !player.casting)) {
      await TrackPlayer.seek(position);
    }
    if (play) {
      await TrackPlayer.play();
    }
  } finally {
    player.restoringQueue = false;
  }
}

/** What became of a queue another device saved. */
export type TakeOver =
  /** It replaced the queue here. */
  | "loaded"
  /** Something is playing here, which only the listener may replace. */
  | "playing"
  /** A queue here is paused, which only the listener may replace. */
  | "kept";

/** A queue another device left, as the player takes it. */
export type QueueElsewhere = {
  items: PlayerTrack[];
  startId: string;
  positionSeconds: number;
  /** The start track's length, for the scrubber until the stream reports it. */
  durationSeconds: number;
  album: PlayerAlbumContext;
};

/**
 * Take over the queue another device left, at its track and position, paused
 * unless `play`. Played as it comes, so shuffle goes off.
 *
 * With `idleSince`, a listenerPlayCount() mark, it loads only where it replaces
 * nothing: no queue, or a preview clip that isn't playing and wasn't started
 * since the mark.
 */
export function takeOverQueue(
  { items, startId, positionSeconds, durationSeconds, album }: QueueElsewhere,
  { play, idleSince }: { play: boolean; idleSince?: number },
): Promise<TakeOver> {
  return inTurn(async (): Promise<TakeOver> => {
    if (idleSince !== undefined) {
      if (isPlaybackActive() || player.listenerPlays !== idleSince)
        return "playing";
      if (player.queueOrder.length > 0 && player.queueAlbumContext)
        return "kept";
      if (player.standIn?.queue) return "kept";
    }
    await Promise.all([playbackSettingsReady(), networkKnown()]);
    const { queue, original } = limitQueue(
      items.map(withCurrentToken),
      startId,
      getPlaybackSettings().queueLimit,
      false,
    );
    const current = queue.find((item) => item.id === startId) ?? queue[0];
    if (!current) return "kept";
    readQueueQuality();
    const started = current.id === startId;
    const position = started ? positionSeconds : 0;
    await loadQueueAt({
      items: queue,
      original,
      current,
      position,
      duration: started ? durationSeconds : 0,
      album,
      station: null,
      shuffle: false,
      repeat: player.repeatMode,
      play,
    });
    persistQueue(position, true);
    return "loaded";
  });
}

function inSavedOrder(items: PlayerTrack[], ids: string[]): PlayerTrack[] {
  const ordered = ids
    .map((id) => items.find((item) => queueEntryId(item) === id))
    .filter((item): item is PlayerTrack => item !== undefined);
  return ordered.length === items.length ? ordered : items;
}

/** How far short of its position a rebuilt track can start and still count. */
const RESUME_TOLERANCE_SECONDS = 2;

/** A report from before this says the track is at its start. */
const TRACK_START_SECONDS = 1;

/**
 * Give the queue the current session's token after a new sign-in replaced the
 * old one, as when a restored backup drops every session, or the address the
 * app now reaches the server at, as when a client certificate moves it onto
 * the gateway. Does nothing when neither has changed.
 *
 * The playlist is rebuilt, not updated: the engine refuses a new URL for the
 * track it holds, and the old URL stops working with the old session. A track
 * that's playing carries on from its place after a short gap. One whose stream
 * has already failed comes back paused there.
 */
export function refreshQueueUrls(): Promise<void> {
  return inTurn(async () => {
    if (!player.currentPlaylistId || !player.displayedTrack) return;
    if (player.queueOrder.every((item) => withCurrentToken(item) === item))
      return;
    const plays = isPlaybackActive();
    // A queue that played out holds its last track where it's parked.
    const position = currentPosition();
    notePlayer(
      `queue rebuilt for a new session at=${Math.floor(position)}s plays=${plays}`,
    );
    await rebuildQueue({
      position,
      duration: player.progressSnapshot.duration,
      plays,
    });
    persistQueue(position);
  });
}

/**
 * Loads the queue again as it stands, since the engine refuses a new source
 * for the track it holds. Only inside a turn.
 */
async function rebuildQueue({
  position,
  duration,
  plays,
}: {
  position: number;
  duration: number;
  plays: boolean;
}): Promise<void> {
  const previousPlaylistId = player.currentPlaylistId;
  if (!previousPlaylistId || !player.displayedTrack) return;
  player.restoringQueue = true;
  try {
    player.pendingRestoreSeek = {
      trackId: queueEntryId(player.displayedTrack),
      position,
      duration,
      resumesPlaying: plays,
    };
    // A track cut off near its end must not read as finished.
    player.lastProgress = null;
    setProgress(position, duration);
    mapQueuedTracks(withCurrentToken);

    // Cleared first, so a failure below can't leave the next play aiming at
    // a playlist that's gone.
    player.currentPlaylistId = null;
    await PlayerQueue.deletePlaylist(previousPlaylistId);
    const playlistId = await PlayerQueue.createPlaylist(PLAYLIST_NAME);
    player.currentPlaylistId = playlistId;
    player.skippedForSource.clear();
    const currentIndex = entryIndex(entryIdOf(player.displayedTrack));
    const starting = startingEngineTrack(player.queueOrder[currentIndex]);
    showSourceOf(starting);
    await PlayerQueue.addTracksToPlaylist(
      playlistId,
      player.queueOrder.map((item, index) =>
        index === currentIndex ? starting : toEngineTrack(item),
      ),
    );
    await PlayerQueue.loadPlaylist(playlistId, currentIndex);
    if (position > 0) {
      await TrackPlayer.seek(position);
    }
    if (plays) {
      await TrackPlayer.play();
      notePreviewLoading();
    }
  } finally {
    player.restoringQueue = false;
  }
}

/**
 * The URLs are unchanged, so the engine treats this as a metadata edit: the
 * playing track carries on, and every track after it loads with the new
 * headers.
 */
export function refreshQueueHeaders(): Promise<void> {
  return inTurn(async () => {
    if (!player.currentPlaylistId || player.queueOrder.length === 0) return;
    await TrackPlayer.updateTracks(player.queueOrder.map(heldEngineTrack));
  });
}

/** Nothing queued and nothing shown. Shuffle and repeat stay as they are. */
function clearQueueState(): void {
  player.wantsPlay = false;
  player.queueOrder = [];
  player.originalOrder = [];
  player.queueAlbumContext = null;
  player.queueStation = null;
  player.addedBeforeClip = [];
  player.removedFromQueue = [];
  player.standIn = null;
  player.pendingRestoreSeek = null;
  player.endedAtQueueEnd = false;
  resetProgress();
  setDisplayedTrack(null);
  refreshQueueSnapshot();
}

/**
 * Stop the player and forget the queue, in memory and in storage. Sign-out
 * calls this, so no part of one account's listening reaches the next.
 *
 * The state goes first, which stops any further save, and the delete runs at
 * the tail of the save chain — a write already queued cannot bring the record
 * back after it.
 */
export function forgetQueue(): Promise<void> {
  return emptyPlayer(() => {
    player.lastSave = player.lastSave.then(clearSavedQueue).catch(() => {});
  });
}

/**
 * Stop the player and empty it for another account, leaving this one's queue
 * in storage where it stopped. Resolves once it's written.
 */
export function putAwayQueue(): Promise<void> {
  return emptyPlayer();
}

/** `forgetSaved` runs last. Without it, the queue is saved first. */
function emptyPlayer(forgetSaved?: () => void): Promise<void> {
  remoteRoute()?.disconnectOutput?.();
  cancelTranscodes();
  forgetLoudness();
  forgetPreviewSources();
  player.queueClaims++;
  leaveCarShelfAccount();
  turnOffSleepTimer();
  // An unreachable server takes seconds a track to check a restored queue.
  player.restoreAbort.abort();
  player.restoreAbort = new AbortController();
  return inTurn(async () => {
    if (!forgetSaved) persistQueue();
    clearQueueState();
    player.shuffleOn = false;
    player.repeatMode = "off";
    notifyModesChanged();

    // An engine that refuses to let go must not keep the record alive, and
    // must not fail the sign-out that asked for this. Every playlist goes,
    // not only the current one: the engine keeps earlier sessions' playlists
    // on disk, stream URLs and session tokens included, and a sign-out with
    // nothing played has no current one. A playlist that will not delete is
    // deleted by the next restore, at the next sign-in or launch.
    try {
      await TrackPlayer.pause();
    } catch {}
    player.repeatHeldOff = false;
    try {
      await TrackPlayer.setRepeatMode(ENGINE_REPEAT_MODE.off);
    } catch {}
    // Before the queue goes, so the device stops rather than play on.
    if (player.casting) await Cast.endCastSession().catch(() => {});
    // The car's shelves hold the account's songs, so they go too.
    forgetCarShelves();
    await deleteEnginePlaylists();
    player.currentPlaylistId = null;

    forgetSaved?.();
    await player.lastSave;
  });
}

/**
 * How close to a track's known end still counts as the end. Progress reports
 * arrive about once a second, so the last one can sit shy of the duration.
 */
const TRACK_END_EPSILON_SECONDS = 2;

function isAtTrackEnd(): boolean {
  return (
    player.lastProgress !== null &&
    player.lastProgress.duration > 0 &&
    player.lastProgress.position >=
      player.lastProgress.duration - TRACK_END_EPSILON_SECONDS
  );
}

/**
 * Whether a repeat just looped the track. Repeat-one loops without a track
 * change on either platform, so the position falling back to the start is the
 * only sign. A flagged seek is the listener's own unless it left the track's end,
 * because iOS can flag the loop as one. An unflagged fall need not start at the
 * end: a long track reports less often, and its reported length can be an estimate.
 */
function hasLooped(position: number, seeked: boolean): boolean {
  if (player.repeatMode !== "one" || player.lastProgress === null) return false;
  if (position >= TRACK_END_EPSILON_SECONDS) return false;
  return seeked ? isAtTrackEnd() : position < player.lastProgress.position;
}

wireEngineOnSubscribe(wireEngineEvents);

function wireEngineEvents(): void {
  if (engineEventsWired) return;
  engineEventsWired = true;

  onNetworkChange((offline) => {
    notePlayer(`network ${offline ? "offline" : "online"}`);
    if (offline) switchToLocalFiles();
    else topUpQueue();
    levelCurrentAndNext();
  });
  onMeteredChange(refreshTranscoding);
  onCachedFilesChange(followCachedFiles);
  onSavedFilesChange(followCachedFiles);
  setStreamAheadReader(playingStreamAhead);
  // Read early, so an offline start knows which tracks are on the phone.
  void audioCacheReady();
  let autoplayOn = getPlaybackSettings().autoplay;
  onPlaybackSettingsChange((next) => {
    refreshTranscoding();
    updatePrefetchWindow();
    if (next.autoplay === autoplayOn) return;
    autoplayOn = next.autoplay;
    if (autoplayOn) topUpQueue();
    else dropAutoplayTracks();
  });

  Cast.onCastStateChange(readCast);
  Cast.onTracksNeedCastUrls(answerCastUrls);
  readCast();

  wireLevelling();

  callbackManager.subscribeToTrackChange(
    function handleTrackChange(engineTrack): void {
      // The engine can report the track it moved to or from a Cast device
      // before the move itself.
      followCast(Cast.isCasting());
      // Beside the engine's own lines, which say when it doesn't pass one on.
      if (player.casting) {
        notePlayer(`cast song change reached the app entry=${engineTrack.id}`);
      }
      // A track the engine moves off while it plays, at its end or on a skip,
      // has played, which ends a run of failed conversions.
      if (
        player.playbackState === "playing" &&
        engineTrack.id !== player.lastTrackChange.entryId
      ) {
        player.skippedForSource.clear();
      }
      player.lastTrackChange = {
        count: player.lastTrackChange.count + 1,
        entryId: engineTrack.id,
      };
      // A car pick is about to become the queue; until then the old one stays.
      if (followCarPick(engineTrack.id)) return;
      if (player.streamed && player.streamed.entryId !== engineTrack.id) {
        withdrawStream(player.streamed.entryId);
      }
      if (
        isResolvedStream(
          player.queueOrder[entryIndex(engineTrack.id)],
          engineTrack.url,
        )
      ) {
        player.streamed = { entryId: engineTrack.id, url: engineTrack.url };
      }
      // Offline, a track that would only fail is passed over for the nearest
      // saved one, the way the player was going: "previous" moves one back.
      // A restored track is left where it is, paused, for a tap on play.
      if (
        (player.pendingRestoreSeek?.trackId !== engineTrack.id ||
          player.pendingRestoreSeek.newPlay) &&
        isUnplayableNow(engineTrack.id)
      ) {
        const from = entryIndex(entryIdOf(player.displayedTrack));
        const to = entryIndex(engineTrack.id);
        skipUnplayable(
          engineTrack.id,
          from >= 0 && to === from - 1 ? -1 : 1,
          player.playbackState === "playing" ||
            player.playbackState === "buffering",
        );
        return;
      }
      const started = asPlayerTrack(engineTrack);
      player.currentEventTrack = started;
      player.lastProgress = null;
      player.endedAtQueueEnd = false;
      player.stoppedToSleep = false;
      // A new track starts at zero. Without this reset the scrubber keeps
      // the old track's position until the first tick arrives. A restored
      // track is the exception: it starts where it was saved, at a length
      // the engine has not read from the stream yet.
      const restored =
        player.pendingRestoreSeek?.trackId === queueEntryId(started)
          ? player.pendingRestoreSeek
          : null;
      if (!restored) player.pendingRestoreSeek = null;
      // Before the track, so the save this triggers pairs the new track with
      // its own position rather than with the last track's.
      setProgress(
        restored?.position ?? 0,
        started.duration || restored?.duration || 0,
      );
      player.playingFrom = {
        entryId: engineTrack.id,
        position: restored?.position ?? 0,
      };
      player.streamRestarts = 0;
      const passedOver = addedPassedOver(engineTrack.id);
      setDisplayedTrack(started);
      bringAddedAfterEngineJump(engineTrack.id, passedOver);
      markPlayed(started.id);
      // A queue rebuilt or restored partway through a track carries on the
      // same play rather than starting a new one.
      if (!restored?.position || restored.newPlay) {
        trackStartedListeners.emit(started);
      }
      if (!restored || restored.newPlay) topUpQueue();
      notePreviewLoading();
      followEngineState();
    },
  );
  callbackManager.subscribeToPlaybackProgressChange(handleProgress);
  TrackPlayer.onSleepTimerEnd(sleepTimerEnded);
  // A player that isn't playing reports no progress, so a seek, such as Back
  // to the start while paused, is its only word on where it is.
  callbackManager.subscribeToSeek(function handleSeek(position, totalDuration) {
    if (player.playbackState !== "playing")
      handleProgress(position, totalDuration, true);
  });
  function handleProgress(
    position: number,
    totalDuration: number,
    isManuallySeeked?: boolean,
  ): void {
    const track = player.currentEventTrack;
    // During a rebuild, a report can only come from the stream being replaced.
    if (!track || player.restoringQueue) return;
    // A song seeked before it has loaded, as when it comes back from a Cast
    // device, is reported without a length.
    const duration = totalDuration || track.duration;
    const restored =
      player.pendingRestoreSeek?.trackId === queueEntryId(track)
        ? player.pendingRestoreSeek
        : null;
    if (restored?.resumesPlaying) {
      // The engine drops a seek sent before the track is ready, and a report
      // means it is. Skipped, so the scrubber never shows the track at zero.
      player.pendingRestoreSeek = null;
      if (position < restored.position - RESUME_TOLERANCE_SECONDS) {
        void TrackPlayer.seek(restored.position);
        return;
      }
    } else if (
      restored &&
      player.playbackState !== "playing" &&
      position < TRACK_START_SECONDS &&
      restored.position >= TRACK_START_SECONDS
    ) {
      // iOS reports a seek to the start as it loads a track held for a tap on
      // play, before the seek to its place lands. Saved, it would lose the
      // place, and replace a queue another device left on the server.
      return;
    }
    // It plays without a tap here, as from the lock screen or on a Cast device
    // since before a relaunch, so the place it was held at is behind it.
    if (player.playbackState === "playing") player.pendingRestoreSeek = null;
    // A Cast device followed again can be paused further on. One at 0 may only
    // be starting the song, and still has to be told.
    if (
      player.casting &&
      restored &&
      position > 0 &&
      Math.abs(position - restored.position) > RESUME_TOLERANCE_SECONDS
    ) {
      player.pendingRestoreSeek = null;
    }
    const seeked = isManuallySeeked === true;
    // Read before this report replaces the last position.
    const looped = hasLooped(position, seeked);
    if (looped) levelFromTheTop();
    const entry = queueEntryId(track);
    if (seeked || looped || player.playingFrom?.entryId !== entry) {
      player.playingFrom = { entryId: entry, position };
    } else if (position - player.playingFrom.position >= PLAYED_ON_SECONDS) {
      // It plays, which ends a run of failed conversions and restarts.
      player.skippedForSource.clear();
      player.streamRestarts = 0;
    }
    if (
      player.playbackState === "playing" &&
      queueEntryId(track) === entryIdOf(player.displayedTrack)
    ) {
      markCurrentTrackHeard();
    }
    if (
      player.playbackState === "playing" &&
      position >= PREPARE_NEXT_AFTER_SECONDS
    ) {
      prepareNextPreview();
    }
    const progress = { track, position, duration, seeked };
    player.lastProgress = progress;
    if (seeked) publishSeekHere();
    if (looped) {
      trackStartedListeners.emit(track);
    }
    progressListeners.emit(progress);
    // Whole-second resolution — see progressSnapshot.
    if (
      Math.floor(player.progressSnapshot.position) !== Math.floor(position) ||
      player.progressSnapshot.duration !== duration
    ) {
      setProgress(position, duration);
    }
    if (
      Math.abs(position - player.lastSavedPosition) >=
      POSITION_SAVE_INTERVAL_SECONDS
    ) {
      persistPosition(position);
    }
  }
  callbackManager.subscribeToPlaybackState(
    function handleStateChange(reported, reason): void {
      const wasPlaying = isPlaybackActive();
      player.engineState = reported;
      if (reported === "playing" || reported === "buffering") {
        player.wantsPlay = true;
      } else if (reason !== undefined && reason !== "end") {
        player.wantsPlay = false;
      }
      const state = loadsPreview(reported) ? "buffering" : reported;
      // iOS gives no reason for a pause from the lock screen, nor for the one
      // between two songs.
      if (state === "paused" && !isAtTrackEnd()) player.wantsPlay = false;
      player.playbackState = state;
      if (state === "playing") player.stoppedToSleep = false;
      if (player.playbackHoldCount > 0 && isPlaybackActive()) {
        void pauseHere().catch(() => {});
      } else if (state === "playing") {
        player.claimPausedByHold = null;
      }
      // A tap shows its track before the engine lets go of the last one.
      if (
        state === "playing" &&
        entryIdOf(player.currentEventTrack) === entryIdOf(player.displayedTrack)
      ) {
        markCurrentTrackHeard();
      }
      // The last track has no next track to change onto. Android reports its
      // completion as the engine stopping, reason "end". iOS reports nothing:
      // the player just pauses at the track's end with no reason, exactly
      // like a user pause — the position tells them apart.
      const endedNaturally = state === "stopped" && reason === "end";
      const endedSilently =
        (state === "stopped" || state === "paused") &&
        reason === undefined &&
        isAtTrackEnd();
      const ended =
        endedNaturally || endedSilently ? player.currentEventTrack : null;
      // Before the listeners and the save, so both have it at its start.
      if (ended) parkAtQueueEnd();
      publishPlaybackState();
      playbackStateChangeListeners.emit(state);
      updatePrefetchWindow();
      if (state === "playing") topUpQueue();
      // Other devices pick up from a pause, so it's saved with where it stopped.
      else if (state !== "buffering") persistQueue();
      if (state === "stopped" && reason === "error") {
        const failed = player.currentEventTrack;
        notePlayer(
          `engine stopped on an error entry=${entryIdOf(player.currentEventTrack)} at=${Math.floor(currentPosition())}s offline=${isOffline()}`,
        );
        // A clip in the queue's place gives way to the queue.
        if (standsIn(player.currentEventTrack)) {
          const clipId = queueEntryId(player.currentEventTrack);
          playbackFailedListeners.emit();
          void putQueueBack(clipId, false);
          return;
        }
        // A streamed track can play out its buffer after the connection goes.
        if (
          player.currentEventTrack &&
          isUnplayableNow(queueEntryId(player.currentEventTrack))
        ) {
          skipUnplayable(queueEntryId(player.currentEventTrack), 1, wasPlaying);
          return;
        }
        playbackFailedListeners.emit();
        if (failed) sourceFailedListeners.emit(failed);
        if (
          failed?.isPreview &&
          (player.casting || player.streamed?.entryId === queueEntryId(failed))
        ) {
          // The engine takes a failure for a stop.
          player.wantsPlay = wasPlaying;
          failPreview(queueEntryId(failed));
          return;
        }
        recoverConversion(wasPlaying);
        recoverLostFile(wasPlaying);
      }
      if (!ended) return;
      if (standsIn(ended)) void putQueueBack(queueEntryId(ended), false);
      // Android's Cast player stops at the end instead of repeating the queue.
      if (
        player.casting &&
        player.repeatMode === "all" &&
        !player.standIn &&
        !player.stoppedToSleep &&
        player.queueOrder[0]
      ) {
        void playQueueItemHere(queueEntryId(player.queueOrder[0])).catch(
          () => {},
        );
      }
    },
  );
}

/**
 * Whether the engine reads as paused or stopped only because the current
 * preview still waits for its source.
 */
function loadsPreview(state: PlaybackState): boolean {
  if (state !== "paused" && state !== "stopped") return false;
  if (!player.wantsPlay || player.casting) return false;
  const current =
    player.displayedTrack &&
    player.queueOrder[entryIndex(entryIdOf(player.displayedTrack))];
  return current?.isPreview === true && waitsForSource(current);
}

/**
 * Publishes the changes the engine may not report: a preview's lookup starting,
 * and the player giving up on it.
 */
function followEngineState(): void {
  const loads = loadsPreview(player.engineState);
  if (!loads && player.wantsPlay) return;
  const state = loads ? "buffering" : player.engineState;
  if (state === player.playbackState) return;
  player.playbackState = state;
  publishPlaybackState();
  playbackStateChangeListeners.emit(state);
}

function readCast(): void {
  followCast(Cast.isCasting());
  readCastDevice();
}

/**
 * Playback moved to or from a Cast device. It's the same play carrying on, so
 * the track keeps its position, as in a rebuilt queue. Back on the phone it
 * waits, paused, for a tap on play, unless the listener brought it back.
 */
function followCast(nowCasting: boolean): void {
  const move = moveCast(nowCasting);
  if (!move) return;
  const { playing, picked } = move;
  const current =
    player.queueOrder[entryIndex(entryIdOf(player.displayedTrack))];
  if (current) {
    player.pendingRestoreSeek = {
      trackId: queueEntryId(current),
      position: currentPosition(),
      duration: player.progressSnapshot.duration,
      ...(playing ? { resumesPlaying: true } : {}),
    };
    showSourceOf(heldEngineTrack(current));
    if (waitsForSource(current)) askForSource(current);
    // From another Cast device too, which left the phone paused in between.
    if (picked) void TrackPlayer.play().catch(() => {});
  }
  // The phone still has the volume from before the move.
  resendVolume();
  updatePrefetchWindow();
}

/** The track shown takes on the source the engine now has for it. */
function showSourceOf(engineTrack: TrackItem): void {
  const shown = asPlayerTrack(engineTrack);
  if (
    player.currentEventTrack &&
    queueEntryId(player.currentEventTrack) === engineTrack.id
  ) {
    player.currentEventTrack = shown;
  }
  if (
    !player.displayedTrack ||
    queueEntryId(player.displayedTrack) !== engineTrack.id
  ) {
    return;
  }
  if (
    shown.audioFormat !== player.displayedTrack.audioFormat ||
    shown.bitrateKbps !== player.displayedTrack.bitrateKbps ||
    shown.converting !== player.displayedTrack.converting ||
    shown.conversionFailed !== player.displayedTrack.conversionFailed ||
    shown.savedCopyUnused !== player.displayedTrack.savedCopyUnused ||
    shown.isClip !== player.displayedTrack.isClip
  ) {
    setDisplayedTrack(shown);
  }
}

/**
 * Turn shuffle on or off. On randomizes the upcoming order and leaves what
 * already played — and what is playing — where it is. Off restores the
 * original album order. Either way the listener's own queue keeps its order
 * and plays next. Reordering in place keeps the current track playing;
 * rebuilding the playlist would restart it. A list that had only partly loaded
 * then sends other songs to come (see refillFromSongList).
 *
 * Chained on the play queue for the same reason plays are: reordering a
 * playlist that a pending play is about to delete would land on the wrong one.
 */
export function setShuffle(on: boolean): Promise<void> {
  const remote = remoteRoute();
  if (remote) return remote.setShuffle(on);
  return setShuffleHere(on);
}

function setShuffleHere(on: boolean): Promise<void> {
  player.shuffleOn = on;
  notifyModesChanged();
  const reordered = inTurn(function reorder(): Promise<void> {
    if (on) return shuffleUpcoming();
    return restoreOriginalOrder();
  });
  refillFromSongList();
  return reordered;
}

/** Counts the refills asked for, so only the latest lands. */
let songListRefills = 0;

/**
 * Replace the songs still to come from a list that had only partly loaded when
 * the queue started: under shuffle with songs drawn from the whole list, and
 * without it with the ones after the song it started from. Until Aurral
 * answers, and if it can't, the loaded songs play on.
 */
function refillFromSongList(): void {
  const list = player.queueAlbumContext?.songList;
  if (!list || isOffline()) return;
  const refill = ++songListRefills;
  readLibraryQueue(list, {
    shuffle: player.shuffleOn,
    exclude: libraryTrackIdsOf([
      ...player.removedFromQueue,
      ...heardSince(list.startId),
    ]),
  })
    .then((tracks) =>
      inTurn(async () => {
        if (refill !== songListRefills) return;
        if (player.queueAlbumContext?.songList !== list) return;
        await replaceListedSongs(list, tracks);
      }),
    )
    .catch(() => {});
}

async function replaceListedSongs(
  list: SongList,
  tracks: LibraryQueueTrack[],
): Promise<void> {
  const playlistId = player.currentPlaylistId;
  const currentIndex = entryIndex(entryIdOf(player.displayedTrack));
  if (!playlistId || currentIndex < 0) return;
  const listed = new Set(
    player.queueOrder
      .slice(currentIndex + 1)
      .filter((item) => !item.added && !item.autoplay)
      .map(queueEntryId),
  );
  const kept = player.queueOrder.filter(
    (item) => !listed.has(queueEntryId(item)),
  );
  const { queueLimit } = getPlaybackSettings();
  const songs = asQueueEntries(
    withoutQueuedIds(queueTracksToPlayerTracks(tracks), [
      ...player.removedFromQueue,
      ...heardSince(list.startId),
      ...kept.slice(currentIndex + 1),
    ]),
    kept,
  ).slice(0, queueLimit > 0 ? queueLimit - 1 : undefined);
  if (songs.length === 0) return;

  // `queueOrder` changes last: with nothing up next, Autoplay would step in.
  if (listed.size > 0) {
    await PlayerQueue.removeTracksFromPlaylist(playlistId, [...listed]);
  }
  const insertAt = addedEndIndex(kept, entryIdOf(player.displayedTrack));
  await PlayerQueue.addTracksToPlaylist(
    playlistId,
    songs.map(toEngineTrack),
    ...(insertAt < kept.length ? [insertAt] : []),
  );
  player.queueOrder = insertedAt(kept, songs, insertAt);
  player.originalOrder = player.queueOrder;
  refreshQueueSnapshot();
}

/**
 * The queue from `startId` to the current song. Those above it in a list are
 * behind it unheard.
 */
function heardSince(startId: string): PlayerTrack[] {
  const current = entryIndex(entryIdOf(player.displayedTrack));
  const start = player.queueOrder.findIndex((item) => item.id === startId);
  return player.queueOrder.slice(
    Math.max(0, Math.min(start, current)),
    current + 1,
  );
}

/** The mode alone, for a play that is about to build its queue in it. */
function setShuffleFor(on: boolean | undefined): void {
  if (on === undefined || on === player.shuffleOn) return;
  player.shuffleOn = on;
  notifyModesChanged();
}

async function shuffleUpcoming(): Promise<void> {
  if (!player.currentPlaylistId) return;
  const state = await TrackPlayer.getState();
  await shuffleUpcomingAfter(
    state.currentTrack?.id ?? null,
    player.currentPlaylistId,
  );
}

async function shuffleUpcomingAfter(
  currentId: string | null,
  playlistId: string,
): Promise<void> {
  // Everything through the current track stays put; -1 (unknown) shuffles all.
  const upcomingStart = entryIndex(currentId) + 1;
  const upcoming = player.queueOrder.slice(upcomingStart);

  await applyOrder(playlistId, [
    ...player.queueOrder.slice(0, upcomingStart),
    ...upcoming.filter((item) => item.added),
    ...shuffled(upcoming.filter((item) => !item.added && !item.autoplay)),
    ...upcoming.filter((item) => item.autoplay),
  ]);
}

async function restoreOriginalOrder(): Promise<void> {
  if (!player.currentPlaylistId) return;
  const currentId = entryIdOf(player.displayedTrack);
  player.originalOrder = withAddedNext(
    player.originalOrder,
    currentId,
    addedAfter(player.queueOrder, currentId),
  );
  await applyOrder(player.currentPlaylistId, player.originalOrder);
}

/** A Fisher–Yates shuffled copy. */
export function shuffled(items: PlayerTrack[]): PlayerTrack[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Reorder the engine playlist, move by move, until it matches the target. */
async function applyOrder(
  playlistId: string,
  target: PlayerTrack[],
): Promise<void> {
  const working = player.queueOrder.map(queueEntryId);
  for (let i = 0; i < target.length; i++) {
    const id = queueEntryId(target[i]);
    if (working[i] === id) continue;
    await PlayerQueue.reorderTrackInPlaylist(playlistId, id, i);
    working.splice(working.indexOf(id), 1);
    working.splice(i, 0, id);
  }
  player.queueOrder = target;
  refreshQueueSnapshot();
}

/**
 * Seconds of playback after which "previous" means "start this track over"
 * rather than "go back one track" — the convention every music player uses.
 */
const RESTART_THRESHOLD_SECONDS = 3;

const ENGINE_REPEAT_MODE = {
  off: "off",
  all: "Playlist",
  one: "track",
} as const;

const APP_REPEAT_MODE: Record<EngineRepeatMode, RepeatMode> = {
  off: "off",
  Playlist: "all",
  track: "one",
};

/**
 * Turn Autoplay on or off: the phone's setting, or while it controls another
 * player, that player's.
 */
export function setAutoplay(on: boolean): Promise<void> {
  const remote = remoteRoute();
  if (remote) return remote.setAutoplay(on);
  setPlaybackSettings({ autoplay: on });
  return Promise.resolve();
}

export function setRepeatMode(mode: RepeatMode): Promise<void> {
  const remote = remoteRoute();
  if (remote) return remote.setRepeatMode(mode);
  return setRepeatModeHere(mode);
}

async function setRepeatModeHere(mode: RepeatMode): Promise<void> {
  followRepeatMode(mode);
  // A clip in the queue's place still ends, and the queue takes the mode.
  if (player.standIn) return followEngineRepeat();
  player.repeatHeldOff = false;
  await TrackPlayer.setRepeatMode(ENGINE_REPEAT_MODE[mode]);
}

function followRepeatMode(mode: RepeatMode): void {
  player.repeatMode = mode;
  notifyModesChanged();
  // Repeat kept the queue going; without it a queue near its end needs more.
  if (mode === "off") topUpQueue();
}

/**
 * CarPlay's repeat button has already switched the engine's mode, so the
 * facade follows it. Android's is a toggle: on is repeat all.
 */
function handleCarButton(
  buttonId: string,
  _track: TrackItem,
  { isActive, repeatMode: engineMode }: NotificationButtonEvent,
): void {
  if (buttonId === SHUFFLE_BUTTON && isActive !== undefined) {
    if (isActive !== player.shuffleOn) void setShuffleHere(isActive);
  } else if (buttonId === REPEAT_BUTTON && engineMode) {
    followRepeatMode(APP_REPEAT_MODE[engineMode]);
    // The engine took the mode, which a clip in the queue's place mustn't.
    player.repeatHeldOff = false;
    void followEngineRepeat().catch(() => {});
  } else if (buttonId === REPEAT_BUTTON && isActive !== undefined) {
    void setRepeatModeHere(isActive ? "all" : "off");
  }
}

/** CarPlay draws its repeat button from the engine's mode and ignores this. */
function showModesOnButtons(): void {
  TrackPlayer.setNotificationButtonState({
    buttonId: SHUFFLE_BUTTON,
    isActive: player.shuffleOn,
  });
  TrackPlayer.setNotificationButtonState({
    buttonId: REPEAT_BUTTON,
    isActive: player.repeatMode !== "off",
  });
}

export function previous(): Promise<void> {
  const remote = remoteRoute();
  if (remote) return remote.previous();
  return previousHere();
}

async function previousHere(): Promise<void> {
  // A queue that played out keeps its scrubbed place here, not on the engine.
  if (
    player.endedAtQueueEnd &&
    currentPosition() >= RESTART_THRESHOLD_SECONDS
  ) {
    return seekHere(0);
  }
  if (player.casting && player.endedAtQueueEnd && player.displayedTrack) {
    return playQueueItemHere(queueEntryId(player.displayedTrack));
  }
  player.pendingRestoreSeek = null;
  const state = await TrackPlayer.getState();
  if (state.currentPosition >= RESTART_THRESHOLD_SECONDS) {
    levelFromTheTop();
    await TrackPlayer.seek(0);
    return;
  }
  await TrackPlayer.skipToPrevious();
}

/**
 * Move from a track that can't play, offline or with its file gone, to the
 * nearest one that can in the given direction, around the queue when it
 * repeats. With none, the player pauses where it is. `play` keeps a paused
 * player paused. Chained on the play queue, like a jump. A track whose saved
 * or fetched file went missing is named once; `lost` says the player just
 * found its file gone.
 */
function skipUnplayable(
  fromId: string,
  direction: 1 | -1,
  play: boolean,
  lost = false,
): void {
  void inTurn(async () => {
    const playlistId = player.currentPlaylistId;
    if (!playlistId) return;
    const target = nearestPlayable(fromId, direction);
    const from = player.queueOrder[entryIndex(fromId)];
    if (from && (takeLostFile(from.id) || lost)) {
      notePlayer(`file gone, passed over entry=${fromId} paused=${!target}`);
      missingFileListeners.emit({ track: from, paused: !target });
    }
    if (!target) {
      await TrackPlayer.pause();
      return;
    }
    await TrackPlayer.playSong(queueEntryId(target), playlistId);
    if (play) await TrackPlayer.play();
  });
}

function nearestPlayable(
  fromId: string,
  direction: 1 | -1,
): PlayerTrack | null {
  const count = player.queueOrder.length;
  const from = entryIndex(fromId);
  if (from < 0) return null;
  for (let step = 1; step < count; step++) {
    const index = from + step * direction;
    const wrapped = ((index % count) + count) % count;
    if (index !== wrapped && player.repeatMode !== "all") return null;
    const item = player.queueOrder[wrapped];
    if (!isUnplayableNow(queueEntryId(item))) return item;
  }
  return null;
}

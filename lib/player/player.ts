import {
  clearSavedQueue,
  readSavedQueue,
  restorableTracks,
  saveQueue,
  toSavedTrack,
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
  queueEntryId,
  toPlayerTrack,
  type PlayerAlbumContext,
  type PlayerClip,
  type PlayerTrack,
} from "@/lib/player/track-item";
import {
  player,
  type PlaybackProgress,
  type PlaybackState,
  type QueueToLoad,
  type RepeatMode,
  type SetAsideQueue,
  type TrackProgress,
} from "@/lib/player/player-state";
import {
  authenticatedImageUrl,
  buildAuthenticatedUrl,
  customHeadersFor,
} from "@/lib/api/client";
import {
  audioCacheReady,
  cancelTranscodes,
  cachedFilePath,
  cachedTranscode,
  checkConversion,
  conversionEndsBefore,
  markPlayed,
  onCachedFilesChange,
  sessionRefused,
  setPrefetchWindow,
  type PrefetchTrack,
} from "@/lib/offline/audio-cache";
import {
  isMetered,
  isOffline,
  networkKnown,
  onMeteredChange,
  onNetworkChange,
} from "@/lib/offline/network";
import {
  canPlayNow,
  isSavedFilePath,
  onSavedFilesChange,
  savedFilePath,
  savedLibraryReady,
  savedLoudness,
  savedTranscode,
  setPlayingTrack,
} from "@/lib/offline/saved-library";
import {
  askLoudness,
  forgetLoudness,
  knownLoudness,
  levelingChoice,
  levelingGain,
  onLoudnessMeasured,
} from "@/lib/player/loudness";
import {
  getPlaybackSettings,
  onPlaybackSettingsChange,
  playbackSettingsReady,
  setPlaybackSettings,
} from "@/lib/player/playback-settings";
import {
  DEFAULT_TRANSCODING,
  TRANSCODE_OUTPUT,
  needsFlacCopy,
  transcodeForSource,
  transcodeKey,
  type TranscodingSettings,
} from "@/lib/player/transcoding";
import {
  conversionOfUrl,
  conversionStreamUrl,
  flacCopyUrl,
  mp4CopyUrl,
} from "@/lib/api/transcoding";
import { fetchServerHealth, serverListsFeature } from "@/lib/api/health";
import {
  castCanReachServer,
  castConversion,
  castUrl,
  castWindow,
} from "@/lib/player/cast";
import { limitQueue } from "@/lib/player/queue-limit";
import { getLibraryRadio } from "@/lib/api/radio";
import { recordPlaylistPlay } from "@/lib/playlist-plays";
import {
  hasRadioSeed,
  radioContext,
  radioExclude,
  radioSeedFor,
  radioTracks,
  type RadioStation,
} from "@/lib/player/radio";
import type { LibraryQueueTrack, Track } from "@/lib/types/library";
import { IS_ANDROID, IS_IOS } from "@/constants/platform";
import { connectCastDevice, stopCastDiscovery } from "@/modules/cast-devices";
import { useSyncExternalStore } from "react";
import {
  Cast,
  Equalizer,
  PlayerQueue,
  TrackPlayer,
  useNowPlaying,
  type CarPlayButton,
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

export type {
  PlaybackProgress,
  PlaybackState,
  RepeatMode,
  TrackProgress,
} from "@/lib/player/player-state";

/**
 * The player facade — the only module in the app that plays through the audio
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
 */

/** The name the engine shows for the current playlist. */
const PLAYLIST_NAME = "Aurral";

let configureOnce: Promise<void> | null = null;
let queueTranscoding: TranscodingSettings = DEFAULT_TRANSCODING;
let queueMetered = false;
/**
 * Whether originals stream as Aurral's MP4 copies, read with the rest so a
 * queue's URLs never change under the engine.
 */
let queueStreamsMp4 = false;

function readQueueQuality() {
  queueTranscoding = getPlaybackSettings().transcoding;
  queueMetered = isMetered();
  queueStreamsMp4 = IS_IOS && serverListsFeature("streamMp4");
}

/** Engine asks already being answered, by playlist and queue entry. */
const resolvingEntries = new Set<string>();
/** Failed conversion streams waiting on Aurral, by playlist and queue entry. */
const recoveringEntries = new Set<string>();
/**
 * Seconds a track plays on from where it started, restarted or was moved to
 * before it counts as playing, which ends a run of failures.
 */
const PLAYED_ON_SECONDS = 10;
/**
 * Tries at a conversion the playing track waits on, with waits doubling from
 * a second between them, about 30 seconds of waiting in all.
 */
const CONVERSION_TRIES = 6;
const CONVERSION_RETRY_MS = 1_000;
/** How far before a track's listed end the engine starts a stream at the latest. */
const STREAM_END_OVERLAP_SECONDS = 0.5;
/**
 * Seconds a waiting track holds off while the server's refusal is checked,
 * so a session check that never answers doesn't leave it silent for good.
 */
const SESSION_WAIT_POLLS = 60;
/** Tracks in a row whose conversion gave up before the player pauses. */
const CONVERSION_FAILURES_IN_A_ROW = 3;

/** A mark to pass to takeOverQueue's `idleSince`. */
export function listenerPlayCount(): number {
  return player.listenerPlays;
}

function configureEngine(): Promise<void> {
  configureOnce ??= TrackPlayer.configure({
    // The notification is what drives the lock screen and headset buttons.
    showInNotification: true,
    // The engine keeps this across launches. Off, Android Auto finds nothing
    // to browse. CarPlay has no switch here.
    androidAutoEnabled: true,
    // Pocket's cache already fetches the upcoming tracks the listener chose.
    // Ask for a missing source only once it becomes the current track.
    lookaheadCount: 0,
    notificationButtons: {
      ios: { carPlay: CARPLAY_BUTTONS },
      // Android Auto and the media notification share these.
      android: [
        {
          id: SHUFFLE_BUTTON,
          title: "Shuffle",
          icon: "shuffle_off",
          activeIcon: "shuffle_on",
        },
        {
          id: REPEAT_BUTTON,
          title: "Repeat",
          icon: "repeat_off",
          activeIcon: "repeat_all",
        },
      ],
    },
  }).then(() => {
    callbackManager.subscribeToNotificationButtonPress(handleCarButton);
    // Set once for every track, so a press flips it for every track.
    showModesOnButtons();
    TrackPlayer.onTracksNeedUpdate((tracks) => {
      const picked = tracks.find(({ id }) => CAR_TRACK_ID.test(id));
      if (picked) {
        // The engine asks again while a pick waits, such as on a second tap.
        if (!carPicksInFlight.has(picked.id)) void handOffCarPick(picked.id);
        return;
      }
      void resolveEngineTracks(tracks).catch(() => {});
    });
  });
  return configureOnce;
}

/**
 * Ready the engine for a car that opened the app with no screen, and delete
 * leftover playlists the car could still play while nothing is queued.
 */
export function preparePlayer(): Promise<void> {
  const run = player.lastPlay.then(async () => {
    await configureEngine();
    if (player.queueOrder.length === 0) await deleteEnginePlaylists();
  });
  player.lastPlay = run.catch(() => {});
  return run;
}

/**
 * Android Auto plays only engine playlists, so each list it opens is one. Its
 * songs have no URL: a pick asks for one, and the facade plays the list.
 */
type CarShelf = {
  listId: string;
  playlistId: string;
  play: (trackId: string) => Promise<boolean>;
};

/**
 * Enough for the lists a car's back stack and their neighbours hold. A list
 * opened again replaces its own shelf, so only other lists count.
 */
const MAX_CAR_SHELVES = 30;
const CAR_SHELF_NAME = "Aurral in the car";
/**
 * Shelf songs carry the run and shelf they're on. The engine loads an earlier
 * run's playlists back, and their shelf numbers start over.
 */
const CAR_RUN = Math.random().toString(36).slice(2, 8);
const CAR_TRACK_ID = /^car-([a-z0-9]+)-(\d+)~(.+)$/;
/** By shelf number, oldest first. */
const carShelves = new Map<number, CarShelf>();
let carShelfCount = 0;
/** Shelves still being built, which the playlist sweep waits for. */
const carShelfBuilds = new Set<Promise<unknown>>();
/** Moves on at sign-out, so a shelf built across it is thrown away. */
let carShelfAccount = 0;
/** Engine track ids of picks being handed to the queue. */
const carPicksInFlight = new Set<string>();
/** Where the queue was when a car pick took the engine off it. */
let carPickFrom: {
  trackId: string;
  position: number;
  playing: boolean;
} | null = null;

/**
 * Shelve a list's songs for Android Auto, in place of the list's last shelf.
 * A pick calls `play`, which resolves true once playback starts. Returns each
 * song's Android Auto media id, in order, or none after a sign-out.
 */
export function shelveForCar(
  listId: string,
  items: PlayerTrack[],
  play: (trackId: string) => Promise<boolean>,
): Promise<string[]> {
  const build = buildCarShelf(listId, items, play);
  const settled = build.catch(() => {});
  carShelfBuilds.add(settled);
  void settled.then(() => carShelfBuilds.delete(settled));
  return build;
}

async function buildCarShelf(
  listId: string,
  items: PlayerTrack[],
  play: (trackId: string) => Promise<boolean>,
): Promise<string[]> {
  const account = carShelfAccount;
  await configureEngine();
  const shelfNumber = ++carShelfCount;
  const playlistId = await PlayerQueue.createPlaylist(CAR_SHELF_NAME);
  const tracks = items.map((item) => ({
    ...engineTrackWithUrl(item, ""),
    id: `car-${CAR_RUN}-${shelfNumber}~${item.id}`,
  }));
  try {
    await PlayerQueue.addTracksToPlaylist(playlistId, tracks);
  } catch (error) {
    void PlayerQueue.deletePlaylist(playlistId).catch(() => {});
    throw error;
  }
  if (account !== carShelfAccount) {
    void PlayerQueue.deletePlaylist(playlistId).catch(() => {});
    return [];
  }
  for (const [oldNumber, shelf] of carShelves) {
    if (shelf.listId === listId) dropCarShelf(oldNumber);
  }
  carShelves.set(shelfNumber, { listId, playlistId, play });
  for (const oldNumber of carShelves.keys()) {
    if (carShelves.size <= MAX_CAR_SHELVES) break;
    dropCarShelf(oldNumber);
  }
  return tracks.map(({ id }) => `${playlistId}:${id}`);
}

function dropCarShelf(shelfNumber: number): void {
  const shelf = carShelves.get(shelfNumber);
  carShelves.delete(shelfNumber);
  if (shelf) void PlayerQueue.deletePlaylist(shelf.playlistId).catch(() => {});
}

/** Remember where the queue was, at the first sign of a pick. */
function noteCarPick(): void {
  if (carPickFrom || !player.displayedTrack) return;
  carPickFrom = {
    trackId: queueEntryId(player.displayedTrack),
    position: currentPosition(),
    playing: isPlaybackActive(),
  };
}

/**
 * Plays a car pick as the queue. A pick that can't play, or whose shelf is
 * gone, returns the engine to the queue; left alone, it would wait for a URL.
 */
async function handOffCarPick(engineTrackId: string): Promise<void> {
  carPicksInFlight.add(engineTrackId);
  noteCarPick();
  try {
    const [, run, shelfNumber, trackId] =
      CAR_TRACK_ID.exec(engineTrackId) ?? [];
    const play =
      run === CAR_RUN ? carShelves.get(Number(shelfNumber))?.play : null;
    const started = await (play?.(trackId) ?? Promise.resolve(false)).catch(
      () => false,
    );
    if (!started) await returnFromCarPick(engineTrackId);
  } finally {
    carPicksInFlight.delete(engineTrackId);
    if (carPicksInFlight.size === 0) carPickFrom = null;
  }
}

/**
 * Put the engine back on the queue where the pick took it from, playing if it
 * was. Does nothing once something else has replaced the pick.
 */
function returnFromCarPick(engineTrackId: string): Promise<void> {
  const from = carPickFrom;
  const run = player.lastPlay.then(async () => {
    const state = await TrackPlayer.getState();
    if (state.currentTrack?.id !== engineTrackId) return;
    const shown = player.displayedTrack;
    const shownIndex = entryIndex(entryIdOf(shown));
    if (!player.currentPlaylistId || !shown || shownIndex < 0) {
      await TrackPlayer.pause();
      return;
    }
    const resume = from?.trackId === queueEntryId(shown) ? from : null;
    const position = resume?.position ?? 0;
    player.restoringQueue = true;
    try {
      player.pendingRestoreSeek = {
        trackId: queueEntryId(shown),
        position,
        duration: player.progressSnapshot.duration,
        ...(resume?.playing ? { resumesPlaying: true } : {}),
      };
      await PlayerQueue.loadPlaylist(player.currentPlaylistId, shownIndex);
      if (position > 0) await TrackPlayer.seek(position);
      if (resume?.playing) await TrackPlayer.play();
    } finally {
      player.restoringQueue = false;
    }
  });
  player.lastPlay = run.catch(() => {});
  return run.catch(() => {});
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
  // One still being built would read as one, so the sweep waits for it.
  await Promise.all(carShelfBuilds);
  const shelfPlaylistIds = new Set(
    [...carShelves.values()].map(({ playlistId }) => playlistId),
  );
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
  player.queueClaims++;
  const run = player.lastPlay.then(async () => {
    await replaceAndPlay([track], track.id, null);
  });
  // A failed play must not wedge every later one.
  player.lastPlay = run.catch(() => {});
  return run;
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
  player.queueClaims++;
  const run = player.lastPlay.then(async () => {
    const aside = player.standIn ? player.standIn.queue : queueToSetAside();
    await replaceAndPlay([track], track.id, null, null, aside);
  });
  player.lastPlay = run.catch(() => {});
  return run;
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
  return putQueueBack(clipId, false);
}

function putQueueBack(
  clipId: string | undefined,
  play: boolean,
): Promise<void> {
  const run = player.lastPlay.then(async () => {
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
  });
  player.lastPlay = run.catch(() => {});
  return run;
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
  const run = player.lastPlay.then(() => {
    setShuffleFor(shuffle);
    return replaceAndPlay(queued, startItem.id, album);
  });
  player.lastPlay = run.then(
    () => {},
    () => {},
  );
  await run;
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
  player.skippedForConversion.clear();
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
  resetProgress();
  const startIndex = items.findIndex((item) => item.id === startId);
  setDisplayedTrack(items[startIndex] ? shownTrack(items[startIndex]) : null);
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

/** A track saved offline or fetched ahead plays from its file. */
function localFilePath(item: PlayerTrack): string | null {
  const profile = transcodeFor(item);
  return savedCopyOf(item, profile) ?? cachedFilePath(item.id, profile);
}

/**
 * The saved file a track plays from, or null when it streams instead, as for
 * a smaller copy with Always Play Saved Copies off.
 */
function savedCopyOf(
  item: PlayerTrack,
  profile: PrefetchTrack["transcode"],
): string | null {
  const path = savedFilePath(item.id);
  if (!path || isOffline()) return path;
  const copyQuality = savedTranscode(item.id);
  if (!copyQuality) return profile?.required ? null : path;
  return queueTranscoding.playSavedCopies ||
    (profile !== undefined && profile.kbps <= copyQuality.kbps)
    ? path
    : null;
}

/**
 * A track's source for the engine: its file, or none yet when the profile
 * asks for a conversion, which the engine asks for when it plays the track,
 * or its stream. Offline too, the original never stands in for a conversion.
 */
function toEngineTrack(item: PlayerTrack): TrackItem {
  const local = localFilePath(item);
  return engineTrackWithUrl(
    item,
    local ?? (transcodeFor(item) ? "" : streamUrlOf(item)),
  );
}

/** What the engine streams when no file on the phone has the track. */
function streamUrlOf(item: PlayerTrack): string {
  if (!item.streamPath || item.isPreview) return item.url;
  if (needsFlacCopy(item.audioFormat)) {
    return flacCopyUrl(item.streamPath) ?? item.url;
  }
  return (queueStreamsMp4 && mp4CopyUrl(item.streamPath)) || item.url;
}

function transcodeFor(item: PlayerTrack): PrefetchTrack["transcode"] {
  if (!item.streamPath || item.isPreview) return undefined;
  return transcodeForSource(queueTranscoding, queueMetered, item);
}

/** The track streaming its conversion, or null when it can't stream one now. */
function conversionStreamOf(item: PlayerTrack): TrackItem | null {
  const transcode = transcodeFor(item);
  if (
    !item.streamPath ||
    !transcode ||
    isOffline() ||
    sessionRefused() ||
    localFilePath(item)
  ) {
    return null;
  }
  const url = conversionStreamUrl(item.streamPath, transcode);
  return url ? engineTrackWithUrl(item, url) : null;
}

/** A source that's ready, or a try at one. */
type ConversionStep<T> = { ready: T } | { attempt: () => Promise<T | null> };

/**
 * A track's file, its stream, or its conversion's stream. Offline or without
 * a session the conversion waits: the original would ignore the profile.
 */
function sourceOf(item: PlayerTrack): ConversionStep<TrackItem> {
  const local = localFilePath(item);
  if (local) return { ready: engineTrackWithUrl(item, local) };
  if (!item.streamPath || !transcodeFor(item)) {
    return {
      ready: engineTrackWithUrl(item, streamUrlOf(withCurrentToken(item))),
    };
  }
  const stream = conversionStreamOf(item);
  return stream ? { ready: stream } : { attempt: () => Promise.resolve(null) };
}

/**
 * The first track of a queue being built. One whose conversion waits, as
 * offline, asks for its source once the queue loads.
 */
function startingEngineTrack(item: PlayerTrack): TrackItem {
  const source = sourceOf(item);
  const starting = "ready" in source ? source.ready : toEngineTrack(item);
  player.streamed = conversionOfUrl(starting.url)
    ? { entryId: starting.id, url: starting.url }
    : null;
  return starting;
}

/** Whether a play or seek has to wait for the phone's source of a track. */
function waitsForSource(item: PlayerTrack): boolean {
  return !player.casting && heldEngineTrack(item).url === "";
}

/**
 * What the engine holds for a queued track, for an update that leaves its
 * source as it is: the track playing can stream its conversion.
 */
function heldEngineTrack(item: PlayerTrack): TrackItem {
  return player.streamed?.entryId === queueEntryId(item)
    ? engineTrackWithUrl(item, player.streamed.url)
    : toEngineTrack(item);
}

/**
 * Tries `step` with doubling waits while `wanted` holds. Null once every try
 * failed, for the queue to move on; undefined once the track isn't wanted.
 */
async function triedConversion<T>(
  item: PlayerTrack,
  wanted: () => boolean,
  step: () => ConversionStep<T>,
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
    const idle = onSession || (heldForTap && heldFailures >= CONVERSION_TRIES);
    const result = idle ? null : await next.attempt();
    if (result !== null) return result;
    if (!wanted()) return undefined;
    let delay = CONVERSION_RETRY_MS;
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
      else if (++failures >= CONVERSION_TRIES) return null;
      delay = CONVERSION_RETRY_MS * 2 ** Math.min(backoffs++, 5);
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
  const source = await triedConversion(item, wanted, () => sourceOf(item));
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
    if (restarts >= CONVERSION_TRIES) {
      moveOnFrom(item, wanted);
      return;
    }
    // Waiting on Aurral, as for a conversion that hasn't started.
    showSourceOf(toEngineTrack(item));
    if (restarts > 0) {
      const delay = CONVERSION_RETRY_MS * 2 ** Math.min(restarts - 1, 5);
      await new Promise((resolve) => setTimeout(resolve, delay));
      if (!wanted()) return;
    }
    const back = await triedConversion(item, wanted, () =>
      player.playbackState === "playing"
        ? { ready: false }
        : {
            attempt: async () =>
              (await checkConversion(streamPath, quality)) || null,
          },
    );
    if (back === undefined || !wanted()) return;
    if (back === null) {
      moveOnFrom(item, wanted);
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
 * Past a track whose audio ended before the place asked for: what the end of
 * the track would have done, with no word of a failure.
 */
function playOnPast(
  item: PlayerTrack,
  wanted: () => boolean,
  resumes: boolean,
): void {
  const run = player.lastPlay.then(async () => {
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
  player.lastPlay = run.catch(() => {});
}

/**
 * Past a track whose conversion never came: on to the next one, around the
 * queue when it repeats, with a word on why. At the end, after a run of such
 * tracks, or once a whole pass of the queue has failed, a pause on it instead.
 * Both skips keep a paused player paused.
 */
function moveOnFrom(item: PlayerTrack, wanted: () => boolean): void {
  const run = player.lastPlay.then(async () => {
    const playlistId = player.currentPlaylistId;
    if (!playlistId || !wanted()) return;
    const entry = queueEntryId(item);
    // The engine's own word on where it is: a tap elsewhere can have moved it
    // before its event got here.
    const onEngine = (await TrackPlayer.getState()).currentTrack;
    if (onEngine && onEngine.id !== entry) return;
    player.skippedForConversion.add(`${playlistId}:${entry}`);
    const target = nearestPlayable(entry, 1);
    const paused =
      !target ||
      player.skippedForConversion.size >= CONVERSION_FAILURES_IN_A_ROW ||
      player.skippedForConversion.has(`${playlistId}:${queueEntryId(target)}`);
    notePlayer(`conversion given up entry=${entry} paused=${paused}`);
    conversionFailedListeners.forEach((listener) =>
      listener({ track: item, paused }),
    );
    if (paused || !target) {
      await TrackPlayer.pause();
      showSourceOf(toEngineTrack(item));
      return;
    }
    const at = entryIndex(queueEntryId(target));
    if (at === entryIndex(entry) + 1) {
      await TrackPlayer.skipToNext();
      return;
    }
    // Unlike the skip to the next track, this one doesn't ask for a source.
    await TrackPlayer.skipToIndex(at);
    if (toEngineTrack(target).url === "") askForSource(target);
  });
  player.lastPlay = run.catch(() => {});
}

/**
 * The engine moved off a track streaming its conversion: the track waits for
 * its source again, a file once fetched or a stream of its own when it plays.
 */
function withdrawStream(entryId: string): void {
  player.streamed = null;
  const run = player.lastPlay.then(async () => {
    const item = player.queueOrder[entryIndex(entryId)];
    // Unless the engine came back to it, holding its stream again.
    if (
      !player.currentPlaylistId ||
      !item ||
      player.streamed?.entryId === entryId
    )
      return;
    await TrackPlayer.updateTracks([toEngineTrack(item)]);
  });
  player.lastPlay = run.catch(() => {});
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
    if (player.skippedForConversion.delete(key)) showSourceOf(track);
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
      moveOnFrom(item, wanted);
      continue;
    }
    // A cover can arrive while the track waits.
    const latest = player.queueOrder[entryIndex(track.id)];
    if (latest && latest !== item) {
      resolved = engineTrackWithUrl(latest, resolved.url);
    }
    if (entryIndex(track.id) >= 0) {
      if (conversionOfUrl(resolved.url)) {
        // A move the engine doesn't ask after can get here before its event.
        if (player.streamed && player.streamed.entryId !== track.id) {
          withdrawStream(player.streamed.entryId);
        }
        player.streamed = { entryId: track.id, url: resolved.url };
      }
      await TrackPlayer.updateTracks([resolved]);
      // Replacing the current item's source can leave its track ID unchanged.
      if (playlist === player.currentPlaylistId) showSourceOf(resolved);
    }
  }
}

function engineTrackWithUrl(item: PlayerTrack, url: string): TrackItem {
  // The engine fetches the lock screen's image with no session header, so the
  // cover needs a token in its URL. It is added here, on the way out, so the
  // queue and its saved copy never hold a token for artwork.
  const artwork = authenticatedImageUrl(item.coverPath) ?? item.artwork;
  // Worked out per URL, so a Deezer clip, a cover or a file gets no custom
  // headers.
  const headers = customHeadersFor(url);
  const artworkHeaders = artwork ? customHeadersFor(artwork) : {};
  const hasHeaders =
    Object.keys(headers).length > 0 || Object.keys(artworkHeaders).length > 0;
  // A conversion streams as Aurral makes it, with no byte ranges, so the
  // engine seeks past what has arrived by asking for it from there.
  const seeksByTimeOffset = conversionOfUrl(url) !== undefined;
  return {
    id: queueEntryId(item),
    title: item.title,
    artist: item.artist,
    album: item.album,
    duration: item.duration,
    url,
    artwork,
    ...(url === "" || hasHeaders || seeksByTimeOffset
      ? {
          extraPayload: {
            headers,
            artworkHeaders,
            ...(url === "" ? { pocketDeferredUrl: true } : {}),
            ...(seeksByTimeOffset ? { pocketSeeksByTimeOffset: true } : {}),
          },
        }
      : {}),
  };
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
  const playable = playableNow(items);
  if (!playable.some((item) => item.id === startId)) return false;
  player.queueClaims++;
  // Now, while the account that started it is still open: one removed while
  // the engine loads must not get the play written back.
  if (context.playlistId) void recordPlaylistPlay(context.playlistId);
  const run = player.lastPlay.then(() => {
    setShuffleFor(shuffle);
    return replaceAndPlay(playable, startId, context);
  });
  player.lastPlay = run.then(
    () => {},
    () => {},
  );
  await run;
  return true;
}

/** How a station start went, for the caller to report. */
export type RadioStart = "started" | "empty" | "offline";

/**
 * A first track plays at once and the station follows; without one nothing
 * changes until Aurral answers, and a later tap wins. Resolves "offline" or
 * "empty" (even with the track playing); rejects when the request fails.
 */
export async function startRadio(
  station: RadioStation,
  first: PlayerTrack | null = null,
): Promise<RadioStart> {
  if (isOffline()) return "offline";
  const claim = ++player.queueClaims;
  if (first) {
    const answer = getLibraryRadio(station.seed, radioExclude([first]));
    // Awaited below, once the track plays; until then a failure must not
    // count as unhandled.
    answer.catch(() => {});
    const run = player.lastPlay.then(async () => {
      await replaceAndPlay([first], first.id, radioContext(station), station);
      // The first batch is already on its way.
      player.lastTopUpKey = topUpKey();
      return player.currentPlaylistId;
    });
    player.lastPlay = run.then(
      () => {},
      () => {},
    );
    const playlistId = await run;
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

  const items = radioTracks(await getLibraryRadio(station.seed));
  if (items.length === 0) return "empty";
  const run = player.lastPlay.then(async () => {
    if (claim !== player.queueClaims) return;
    await replaceAndPlay(items, items[0].id, radioContext(station), station);
  });
  player.lastPlay = run.then(
    () => {},
    () => {},
  );
  await run;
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
  const run = player.lastPlay.then(async () => {
    if (playlistId !== player.currentPlaylistId) return;
    const isStillWanted = autoplay
      ? !player.queueStation && getPlaybackSettings().autoplay
      : player.queueStation !== null;
    if (!isStillWanted) return;
    const items = withoutQueuedIds(radioTracks(tracks), [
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
    if (ranOut) {
      player.endedAtQueueEnd = false;
      player.pendingRestoreSeek = null;
      resetProgress();
      setDisplayedTrack(shownTrack(items[0]));
      await TrackPlayer.playSong(queueEntryId(items[0]), playlistId);
      await TrackPlayer.play();
    }
  });
  player.lastPlay = run.catch(() => {});
  return run;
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
  const run = player.lastPlay.then(async () => {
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
  player.lastPlay = run.catch(() => {});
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

function entryIdOf(item: PlayerTrack | null): string | null {
  return item ? queueEntryId(item) : null;
}

/** Where the entry with queue id `entryId` sits in the queue, or -1. */
function entryIndex(entryId: string | null): number {
  return player.queueOrder.findIndex((item) => queueEntryId(item) === entryId);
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
  const run = player.lastPlay.then(async () => {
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
  player.lastPlay = run.catch(() => {});
  return run;
}

function mapQueuedTracks(update: (item: PlayerTrack) => PlayerTrack): void {
  player.queueOrder = player.queueOrder.map(update);
  player.originalOrder = player.originalOrder.map(update);
  if (player.currentEventTrack)
    player.currentEventTrack = update(player.currentEventTrack);
  refreshQueueSnapshot();
  if (player.displayedTrack) setDisplayedTrack(update(player.displayedTrack));
}

export async function pause(): Promise<void> {
  await TrackPlayer.pause();
  persistQueue();
}

/**
 * Pause the engine only while a preview clip holds it — clips are the only
 * queues without an album context. Preview surfaces fire this on blur and
 * on navigation, and album playback must survive those moments. So must a
 * clip in the queue's place, which no preview surface started.
 */
export async function pauseClip(): Promise<void> {
  if (player.queueAlbumContext !== null || player.standIn) return;
  await pause();
}

export async function resume(): Promise<void> {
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
    player.skippedForConversion.delete(
      `${player.currentPlaylistId}:${queueEntryId(current)}`,
    )
  ) {
    showSourceOf(heldEngineTrack(current));
  }
}

/**
 * One control for a play/pause button. Pause when playing; resume when
 * paused mid-track. After the queue plays out, resume would produce
 * silence — play the track the player shows again instead, from where it's
 * shown.
 */
export function togglePlayback(): Promise<void> {
  if (
    player.playbackState === "playing" ||
    player.playbackState === "buffering"
  ) {
    return pause();
  }
  if (player.endedAtQueueEnd && player.displayedTrack) {
    return playQueueItem(
      queueEntryId(player.displayedTrack),
      currentPosition(),
    );
  }
  return resume();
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
    paused = pause().catch(() => {});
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
  await resume();
}

export async function next(): Promise<void> {
  // Past a clip in the queue's place is the queue, playing on if it played.
  if (player.standIn)
    return putQueueBack(player.standIn.clipId, isPlaybackActive());
  // A Cast device that played the queue out holds nothing to skip within.
  if (player.casting && player.endedAtQueueEnd) {
    const after = player.displayedTrack && trackAfter(player.displayedTrack);
    return after ? playQueueItem(queueEntryId(after)) : undefined;
  }
  player.pendingRestoreSeek = null;
  await TrackPlayer.skipToNext();
}

/** Move playback to a position, in seconds, within the current track. */
export async function seekTo(positionSeconds: number): Promise<void> {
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
  const run = player.lastPlay.then(async () => {
    if (!player.currentPlaylistId) return;
    await bringAddedAfter(id, addedPassedOver(id), player.currentPlaylistId);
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
  player.lastPlay = run.catch(() => {});
  return run;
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
  const run = player.lastPlay.then(async () => {
    if (!player.currentPlaylistId || entryIdOf(player.displayedTrack) !== id)
      return;
    await bringAddedAfter(id, waiting, player.currentPlaylistId);
    refreshQueueSnapshot();
  });
  player.lastPlay = run.catch(() => {});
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
  const run = player.lastPlay.then(async (): Promise<number> => {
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
  player.lastPlay = run.then(
    () => {},
    () => {},
  );
  return run;
}

/**
 * Drop a deleted Library song from the queue. Playing, it gives way to the next
 * track, or at the end to the one before, paused; alone, it clears the queue.
 */
export function removeLibraryTrackFromQueue(
  libraryTrackId: string,
): Promise<void> {
  const run = player.lastPlay.then(async () => {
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
  player.lastPlay = run.catch(() => {});
  return run;
}

/**
 * Take songs out by queue id; one playing by then gives way as a deleted song
 * does. This queue's station and Autoplay won't queue them again.
 */
export function removeFromQueue(entryIds: readonly string[]): Promise<void> {
  const run = player.lastPlay.then(async () => {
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
  player.lastPlay = run.catch(() => {});
  return run;
}

/**
 * Take a section's songs out by queue id, except one playing by then. Clearing
 * the source ends its station, which would only refill it.
 */
export function clearFromQueue(
  entryIds: readonly string[],
  section: "added" | "source",
): Promise<void> {
  const run = player.lastPlay.then(async () => {
    const playlistId = player.currentPlaylistId;
    if (!playlistId) return;
    const picked = new Set(entryIds);
    const cleared = player.queueOrder
      .slice(entryIndex(entryIdOf(player.displayedTrack)) + 1)
      .filter((item) => picked.has(queueEntryId(item)));
    if (cleared.length === 0) return;
    if (section === "source") player.queueStation = null;
    player.removedFromQueue = [
      ...player.removedFromQueue,
      ...cleared.map((item) => ({ ...item, cleared: true as const })),
    ];
    await dropEntries(playlistId, new Set(cleared.map(queueEntryId)));
    player.lastTopUpKey = null;
    topUpQueue();
  });
  player.lastPlay = run.catch(() => {});
  return run;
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
  const run = player.lastPlay.then(async () => {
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
  player.lastPlay = run.catch(() => {});
  return run;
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
    // As in forgetQueue: a station's first batch, or a transcode of a
    // removed file, must not land on the cleared queue.
    player.queueClaims++;
    cancelTranscodes();
    clearQueueState();
    try {
      await TrackPlayer.pause();
    } catch {}
    await PlayerQueue.deletePlaylist(playlistId).catch(() => {});
    player.currentPlaylistId = null;
    player.lastSave = player.lastSave.then(clearSavedQueue).catch(() => {});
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

type Listener<T> = (value: T) => void;

const trackStartedListeners = new Set<Listener<PlayerTrack>>();
const progressListeners = new Set<Listener<PlaybackProgress>>();
const playbackStateChangeListeners = new Set<Listener<PlaybackState>>();
const playbackFailedListeners = new Set<() => void>();
/** A track moved past, or paused on, because its conversion never came. */
export type ConversionFailure = { track: PlayerTrack; paused: boolean };
const conversionFailedListeners = new Set<Listener<ConversionFailure>>();

// Wake-up calls for the player hooks. They carry no payload — each hook
// re-reads its snapshot below, and useSyncExternalStore drops the render
// when the snapshot did not change.
const displayedTrackListeners = new Set<() => void>();
const playbackStateListeners = new Set<() => void>();
const queueChangedListeners = new Set<() => void>();
const modesChangedListeners = new Set<() => void>();
const progressTickListeners = new Set<() => void>();

let engineEventsWired = false;

/** Shuffle and repeat together, for the controls that toggle them. */
export type PlayerModes = { shuffle: boolean; repeat: RepeatMode };

/** The queue in play order, with the id of the track the player is on. */
export type QueueSnapshot = {
  items: PlayerTrack[];
  /** The current entry's queueEntryId, which tells copies of a song apart. */
  currentId: string | null;
  /** The album the queue came from. Null for a single clip. */
  album: PlayerAlbumContext | null;
};

let queueSnapshot: QueueSnapshot = {
  items: [],
  currentId: null,
  album: null,
};
let modesSnapshot: PlayerModes = { shuffle: false, repeat: "off" };

function setProgress(position: number, duration: number): void {
  player.progressSnapshot = { position, duration };
  progressTickListeners.forEach((listener) => listener());
}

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
  displayedTrackListeners.forEach((listener) => listener());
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
  queueSnapshot = {
    items: player.queueOrder,
    currentId: entryIdOf(player.displayedTrack),
    album: player.queueAlbumContext,
  };
  queueChangedListeners.forEach((listener) => listener());
  persistQueue();
  updatePrefetchWindow();
  levelCurrentAndNext();
  sendCastUrls();
}

function notifyModesChanged(): void {
  modesSnapshot = { shuffle: player.shuffleOn, repeat: player.repeatMode };
  modesChangedListeners.forEach((listener) => listener());
  if (configureOnce) showModesOnButtons();
  persistQueue();
  updatePrefetchWindow();
  levelCurrentAndNext();
}

/*
 * Levelling. The engine has one volume for the player, so it's set again at
 * every track change: full, or lower for a track Aurral measured as loud. A
 * quiet track turned up gets its own boost from the engine, and the next
 * track's is sent ahead, so a gapless move starts it at its level.
 */

/** The engine's volume as last set, from 0 to 100. Null until it's set. */
let engineVolume: number | null = null;
/** Over 1 when the track shown is turned up. Chosen with its volume. */
let shownTrackBoost = 1;
/** The boosts last sent, to skip sending the same again. */
let sentBoosts: string | null = null;
/**
 * Once the current track has played, a measurement waits for it to start again
 * rather than turn it down mid-song, as on the web.
 */
let currentTrackHeard = false;

function levelFromTheTop(): void {
  currentTrackHeard = false;
  applyVolume();
}

/** Undefined while Aurral hasn't said; null when there's nothing to level. */
function loudnessOf(item: PlayerTrack): number | null | undefined {
  if (!item.streamPath || item.isPreview) return null;
  return savedLoudness(item.id) ?? knownLoudness(item.streamPath);
}

/** The share of full volume that levels the track. Over 1 turns it up. */
function levelFor(item: PlayerTrack | null): number {
  const leveling = levelingChoice(getPlaybackSettings());
  const lufs = item && leveling ? loudnessOf(item) : null;
  return typeof lufs === "number" && leveling
    ? levelingGain(lufs, leveling)
    : 1;
}

function applyVolume(): void {
  // A Cast device plays on while iOS suspends the app, when nothing could
  // level its next track, so it plays every track at full.
  if (player.casting) return;
  const level = levelFor(player.displayedTrack);
  shownTrackBoost = Math.max(1, level);
  sendBoosts();
  const volume = Math.min(1, level) * 100;
  if (volume === engineVolume) return;
  engineVolume = volume;
  TrackPlayer.setVolume(volume).catch(() => {
    if (engineVolume === volume) engineVolume = null;
  });
}

function sendBoosts(): void {
  const current = player.displayedTrack;
  const next = current && trackAfter(current);
  const boosts: Record<string, number> = {};
  if (current && shownTrackBoost > 1) {
    boosts[queueEntryId(current)] = shownTrackBoost;
  }
  const nextId = next && queueEntryId(next);
  const nextBoost = levelFor(next);
  // A track that repeats alone keeps the boost chosen as it started.
  if (current && nextId && nextId !== queueEntryId(current) && nextBoost > 1) {
    boosts[nextId] = nextBoost;
  }
  const sending = JSON.stringify(boosts);
  if (sending === sentBoosts) return;
  sentBoosts = sending;
  TrackPlayer.setTrackBoosts(boosts).catch(() => {
    if (sentBoosts === sending) sentBoosts = null;
  });
}

/** Equalizer.isEnabled answers the old state until a change lands. */
let sentEqualizerOn: boolean | null = null;

/**
 * On iOS the engine turns a track up in its audio tap, which it puts on queued
 * items only while its equalizer is on. Pocket keeps the equalizer flat.
 */
function followTurnUpSwitch(): void {
  if (!IS_IOS) return;
  const on = getPlaybackSettings().turnUpQuietTracks;
  if (on === (sentEqualizerOn ?? Equalizer.isEnabled())) return;
  sentEqualizerOn = on;
  Equalizer.setEnabled(on).catch(() => {
    if (sentEqualizerOn === on) sentEqualizerOn = null;
  });
}

/** The current track's and the next one's, so the next starts level. */
function levelCurrentAndNext(): void {
  const current = player.displayedTrack;
  const wanted =
    current && levelingChoice(getPlaybackSettings()) && !isOffline()
      ? [current, trackAfter(current)]
      : [];
  askLoudness(
    wanted.flatMap((item) =>
      item?.streamPath && loudnessOf(item) === undefined
        ? [item.streamPath]
        : [],
    ),
  );
  sendBoosts();
}

/** Repeat all wraps around to the top. */
function trackAfter(current: PlayerTrack): PlayerTrack | null {
  const index = entryIndex(queueEntryId(current));
  if (index < 0) return null;
  const at =
    index + 1 < player.queueOrder.length
      ? index + 1
      : player.repeatMode === "all"
        ? 0
        : -1;
  return at >= 0 && at !== index ? player.queueOrder[at] : null;
}

/**
 * Name the tracks to fetch ahead: the next ones in the queue as it stands, not
 * the one playing. Repeat all wraps around to the top. A preview clip has
 * nothing to fetch.
 */
function updatePrefetchWindow(): void {
  const current = player.queueAlbumContext ? player.displayedTrack : null;
  const index = entryIndex(entryIdOf(current));
  const ahead = Math.min(
    getPlaybackSettings().prefetchAhead,
    player.queueOrder.length - 1,
  );
  const upcoming: PlayerTrack[] = [];
  for (let step = 1; index >= 0 && step <= ahead; step++) {
    const at = index + step;
    if (at >= player.queueOrder.length && player.repeatMode !== "all") break;
    upcoming.push(player.queueOrder[at % player.queueOrder.length]);
  }
  // Not while paused, while a stream is still buffering its start, or for a
  // Cast device, which fetches its own.
  setPrefetchWindow(
    upcoming.flatMap((item) => toPrefetchTrack(item) ?? []),
    current?.id ?? null,
    player.playbackState === "playing" && !player.casting,
  );
}

/** A track that plays its saved copy needs no fetch, and a clip has no file. */
function toPrefetchTrack(item: PlayerTrack): PrefetchTrack | null {
  const transcode = transcodeFor(item);
  if (!item.streamPath || savedCopyOf(item, transcode) !== null) return null;
  return {
    id: item.id,
    streamPath: item.streamPath,
    audioFormat: item.audioFormat,
    transcode,
  };
}

/*
 * Saving and restoring the queue. Only a library queue is saved: a preview
 * clip has no album and no path to build a URL from.
 */

/** Seconds of playback between position writes. Ticks arrive far faster. */
const POSITION_SAVE_INTERVAL_SECONDS = 5;

/** A save of the queue, for keeping the server's copy in step. */
export type QueueSaved = {
  queue: SavedQueue;
  /** Playing or buffering when it was saved. */
  playing: boolean;
  /**
   * The queue as a restore or another device left it, which the listener
   * hasn't touched here yet.
   */
  baseline: boolean;
};

const queueSavedListeners = new Set<Listener<QueueSaved>>();

/** Hear every save of the queue. Returns unsubscribe. */
export function onQueueSaved(listener: Listener<QueueSaved>): () => void {
  wireEngineEvents();
  queueSavedListeners.add(listener);
  return function unsubscribe(): void {
    queueSavedListeners.delete(listener);
  };
}

function persistQueue(position?: number, baseline = false): void {
  if (player.restoringQueue) return;
  const album = player.queueAlbumContext;
  if (!album || player.queueOrder.length === 0) return;

  const items = player.queueOrder
    .map(toSavedTrack)
    .filter((item) => item !== null);
  if (items.length === 0) return;

  player.lastSavedPosition = position ?? currentPosition();
  const record = {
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
  player.lastSave = player.lastSave
    .then(() => saveQueue(record))
    .catch(() => {});
  const saved = { queue: record, playing: isPlaybackActive(), baseline };
  queueSavedListeners.forEach((listener) => listener(saved));
}

/** Playing, or buffering on the way to it. */
export function isPlaybackActive(): boolean {
  return (
    player.playbackState === "playing" || player.playbackState === "buffering"
  );
}

export function hasQueue(): boolean {
  return queueSnapshot.items.length > 0;
}

/**
 * Seconds into the current track, as of the engine's last report. For a
 * display that keeps its own clock between reports, which come once a second.
 */
export function currentPosition(): number {
  return player.lastProgress?.position ?? player.progressSnapshot.position;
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
  const run = player.lastPlay.then(() => restoreNow(signal));
  player.lastPlay = run.then(
    () => {},
    () => {},
  );
  return run;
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

  // A saved or fetched track plays from its file, so the server isn't asked
  // about it. Offline, the others still come back, passed over until the
  // connection does.
  await Promise.all([
    savedLibraryReady(),
    audioCacheReady(),
    networkKnown(),
    playbackSettingsReady(),
  ]);
  const items = await restorableTracks(
    saved,
    (id) => savedFilePath(id) !== null || cachedFilePath(id) !== null,
    signal,
  );
  // With the account left, no track has a URL. Its queue isn't empty.
  if (signal.aborted) return false;
  readQueueQuality();
  if (items.length === 0) {
    await clearSavedQueue();
    return false;
  }

  // A dropped saved track sends the queue back to its head.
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
  return true;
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
    player.skippedForConversion.clear();
    player.queueOrder = items;
    player.originalOrder = queue.original;
    player.queueAlbumContext = queue.album;
    player.queueStation = queue.station;
    player.addedBeforeClip = [];
    player.removedFromQueue = [];
    player.lastTopUpKey = null;
    player.shuffleOn = queue.shuffle;
    player.repeatMode = queue.repeat;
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
  const run = player.lastPlay.then(async (): Promise<TakeOver> => {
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
  player.lastPlay = run.then(
    () => {},
    () => {},
  );
  return run;
}

function inSavedOrder(items: PlayerTrack[], ids: string[]): PlayerTrack[] {
  const ordered = ids
    .map((id) => items.find((item) => queueEntryId(item) === id))
    .filter((item): item is PlayerTrack => item !== undefined);
  return ordered.length === items.length ? ordered : items;
}

/** How far short of its position a rebuilt track can start and still count. */
const RESUME_TOLERANCE_SECONDS = 2;

/** Returns the same object when the URL already holds the current token. */
function withCurrentToken(item: PlayerTrack): PlayerTrack {
  const url = item.streamPath ? buildAuthenticatedUrl(item.streamPath) : null;
  return url && url !== item.url ? { ...item, url } : item;
}

/**
 * Give the queue the current session's token after a new sign-in replaced the
 * old one, as when a restored backup drops every session. Does nothing when the
 * token hasn't changed.
 *
 * The playlist is rebuilt, not updated: the engine refuses a new URL for the
 * track it holds, and the old URL stops working with the old session. A track
 * that's playing carries on from its place after a short gap. One whose stream
 * has already failed comes back paused there.
 */
export function refreshQueueUrls(): Promise<void> {
  const run = player.lastPlay.then(async () => {
    if (!player.currentPlaylistId || !player.displayedTrack) return;
    if (player.queueOrder.every((item) => withCurrentToken(item) === item))
      return;

    const wasPlaying =
      player.playbackState === "playing" ||
      player.playbackState === "buffering";
    // A queue that played out holds its last track where it's parked.
    const position = currentPosition();
    const duration = player.progressSnapshot.duration;
    const previousPlaylistId = player.currentPlaylistId;

    notePlayer(
      `queue rebuilt for a new session at=${Math.floor(position)}s plays=${wasPlaying}`,
    );
    player.restoringQueue = true;
    try {
      player.pendingRestoreSeek = {
        trackId: queueEntryId(player.displayedTrack),
        position,
        duration,
        resumesPlaying: wasPlaying,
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
      player.skippedForConversion.clear();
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
      if (wasPlaying) {
        await TrackPlayer.play();
      }
    } finally {
      player.restoringQueue = false;
    }
    persistQueue(position);
  });
  player.lastPlay = run.catch(() => {});
  return run;
}

/**
 * The URLs are unchanged, so the engine treats this as a metadata edit: the
 * playing track carries on, and every track after it loads with the new
 * headers.
 */
export function refreshQueueHeaders(): Promise<void> {
  const run = player.lastPlay.then(async () => {
    if (!player.currentPlaylistId || player.queueOrder.length === 0) return;
    await TrackPlayer.updateTracks(player.queueOrder.map(heldEngineTrack));
  });
  player.lastPlay = run.catch(() => {});
  return run;
}

/** Nothing queued and nothing shown. Shuffle and repeat stay as they are. */
function clearQueueState(): void {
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
  cancelTranscodes();
  forgetLoudness();
  player.queueClaims++;
  carShelfAccount++;
  // An unreachable server takes seconds a track to check a restored queue.
  player.restoreAbort.abort();
  player.restoreAbort = new AbortController();
  const run = player.lastPlay.then(async () => {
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
    carShelves.clear();
    await deleteEnginePlaylists();
    player.currentPlaylistId = null;

    forgetSaved?.();
    await player.lastSave;
  });
  player.lastPlay = run.catch(() => {});
  return run;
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
  // Read early, so an offline start knows which tracks are on the phone.
  void audioCacheReady();
  let autoplayOn = getPlaybackSettings().autoplay;
  let leveling = getPlaybackSettings();
  onPlaybackSettingsChange((next) => {
    refreshTranscoding();
    updatePrefetchWindow();
    if (
      next.levelLoudTracks !== leveling.levelLoudTracks ||
      next.turnUpQuietTracks !== leveling.turnUpQuietTracks
    ) {
      leveling = next;
      followTurnUpSwitch();
      applyVolume();
      levelCurrentAndNext();
    }
    if (next.autoplay === autoplayOn) return;
    autoplayOn = next.autoplay;
    if (autoplayOn) topUpQueue();
    else dropAutoplayTracks();
  });

  Cast.onCastStateChange(readCast);
  Cast.onTracksNeedCastUrls(answerCastUrls);
  readCast();

  onLoudnessMeasured((streamPath) => {
    if (
      !currentTrackHeard &&
      player.displayedTrack?.streamPath === streamPath
    ) {
      applyVolume();
    } else {
      sendBoosts();
    }
  });
  void playbackSettingsReady().then(followTurnUpSwitch);

  callbackManager.subscribeToTrackChange(
    function handleTrackChange(engineTrack): void {
      // The engine can report the track it moved to or from a Cast device
      // before the move itself.
      followCast(Cast.isCasting());
      // A track the engine moves off while it plays, at its end or on a skip,
      // has played, which ends a run of failed conversions.
      if (
        player.playbackState === "playing" &&
        engineTrack.id !== player.lastTrackChange.entryId
      ) {
        player.skippedForConversion.clear();
      }
      player.lastTrackChange = {
        count: player.lastTrackChange.count + 1,
        entryId: engineTrack.id,
      };
      // A car pick is about to become the queue; until then the old one stays.
      if (CAR_TRACK_ID.test(engineTrack.id)) {
        noteCarPick();
        return;
      }
      if (player.streamed && player.streamed.entryId !== engineTrack.id) {
        withdrawStream(player.streamed.entryId);
      }
      if (conversionOfUrl(engineTrack.url)) {
        player.streamed = { entryId: engineTrack.id, url: engineTrack.url };
      }
      if (carPicksInFlight.size === 0) carPickFrom = null;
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
        trackStartedListeners.forEach((listener) => listener(started));
      }
      if (!restored || restored.newPlay) topUpQueue();
    },
  );
  callbackManager.subscribeToPlaybackProgressChange(handleProgress);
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
    // The engine drops a seek sent before the track is ready, and a report
    // means it is. Skipped, so the scrubber never shows the track at zero.
    const resuming = player.pendingRestoreSeek?.resumesPlaying
      ? player.pendingRestoreSeek
      : null;
    if (resuming?.trackId === queueEntryId(track)) {
      player.pendingRestoreSeek = null;
      if (position < resuming.position - RESUME_TOLERANCE_SECONDS) {
        void TrackPlayer.seek(resuming.position);
        return;
      }
    }
    // It plays without a tap here, as from the lock screen or on a Cast device
    // since before a relaunch, so the place it was held at is behind it.
    if (player.playbackState === "playing") player.pendingRestoreSeek = null;
    const seeked = isManuallySeeked === true;
    // Read before this report replaces the last position.
    const looped = hasLooped(position, seeked);
    if (looped) levelFromTheTop();
    const entry = queueEntryId(track);
    if (seeked || looped || player.playingFrom?.entryId !== entry) {
      player.playingFrom = { entryId: entry, position };
    } else if (position - player.playingFrom.position >= PLAYED_ON_SECONDS) {
      // It plays, which ends a run of failed conversions and restarts.
      player.skippedForConversion.clear();
      player.streamRestarts = 0;
    }
    if (
      player.playbackState === "playing" &&
      queueEntryId(track) === entryIdOf(player.displayedTrack)
    ) {
      currentTrackHeard = true;
    }
    const progress = { track, position, duration: totalDuration, seeked };
    player.lastProgress = progress;
    if (looped) {
      trackStartedListeners.forEach((listener) => listener(track));
    }
    progressListeners.forEach((listener) => listener(progress));
    // Whole-second resolution — see progressSnapshot.
    if (
      Math.floor(player.progressSnapshot.position) !== Math.floor(position) ||
      player.progressSnapshot.duration !== totalDuration
    ) {
      player.progressSnapshot = { position, duration: totalDuration };
      progressTickListeners.forEach((listener) => listener());
    }
    if (
      Math.abs(position - player.lastSavedPosition) >=
      POSITION_SAVE_INTERVAL_SECONDS
    ) {
      persistQueue(position);
    }
  }
  callbackManager.subscribeToPlaybackState(
    function handleStateChange(state, reason): void {
      const wasPlaying =
        player.playbackState === "playing" ||
        player.playbackState === "buffering";
      player.playbackState = state;
      if (player.playbackHoldCount > 0 && isPlaybackActive()) {
        void pause().catch(() => {});
      } else if (state === "playing") {
        player.claimPausedByHold = null;
      }
      // A tap shows its track before the engine lets go of the last one.
      if (
        state === "playing" &&
        entryIdOf(player.currentEventTrack) === entryIdOf(player.displayedTrack)
      ) {
        currentTrackHeard = true;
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
      playbackStateListeners.forEach((listener) => listener());
      playbackStateChangeListeners.forEach((listener) => listener(state));
      updatePrefetchWindow();
      if (state === "playing") topUpQueue();
      // Other devices pick up from a pause, so it's saved with where it stopped.
      else if (state !== "buffering") persistQueue();
      if (state === "stopped" && reason === "error") {
        notePlayer(
          `engine stopped on an error entry=${entryIdOf(player.currentEventTrack)} at=${Math.floor(currentPosition())}s offline=${isOffline()}`,
        );
        // A clip in the queue's place gives way to the queue.
        if (standsIn(player.currentEventTrack)) {
          const clipId = queueEntryId(player.currentEventTrack);
          playbackFailedListeners.forEach((listener) => listener());
          void returnToQueue(clipId);
          return;
        }
        // A streamed track can play out its buffer after the connection goes.
        if (
          player.currentEventTrack &&
          isUnplayableNow(queueEntryId(player.currentEventTrack))
        ) {
          skipUnplayable(queueEntryId(player.currentEventTrack), 1, true);
          return;
        }
        playbackFailedListeners.forEach((listener) => listener());
        recoverConversion(wasPlaying);
      }
      if (!ended) return;
      if (standsIn(ended)) void returnToQueue(queueEntryId(ended));
      // Android's Cast player stops at the end instead of repeating the queue.
      if (
        player.casting &&
        player.repeatMode === "all" &&
        !player.standIn &&
        player.queueOrder[0]
      ) {
        void playQueueItem(queueEntryId(player.queueOrder[0])).catch(() => {});
      }
    },
  );
}

/*
 * Google Cast. The engine moves playback between the phone and the device and
 * keeps its controls and events, so the facade only supplies the device's URLs
 * and leaves out what belongs to the phone: its files, conversions and volume.
 */

let castDeviceName: string | null = null;
const castListeners = new Set<() => void>();
const castFailedListeners = new Set<Listener<string>>();

function readCast(): void {
  followCast(Cast.isCasting());
  castDeviceName = player.casting
    ? (Cast.getCastDeviceName() ?? "Cast device")
    : null;
  castListeners.forEach((listener) => listener());
}

const CAST_MOVE_TIMEOUT_MS = 30_000;
/**
 * Where the listener moved a play to. The engine pauses as it leaves a Cast
 * device, since the TV may just have gone off, so a picked move plays on.
 */
let castMove: { toDevice: boolean; until: number } | null = null;

function expectCastMove(toDevice: boolean): void {
  castMove = isPlaybackActive()
    ? { toDevice, until: Date.now() + CAST_MOVE_TIMEOUT_MS }
    : null;
}

/** Resolves false when it can't connect. */
export async function playOnCastDevice(id: string): Promise<boolean> {
  expectCastMove(true);
  const connected = await connectCastDevice(id).catch(() => false);
  if (!connected) castMove = null;
  return connected;
}

export async function leaveCastDevice(): Promise<void> {
  expectCastMove(false);
  await Cast.endCastSession();
}

const CAST_START_TIMEOUT_MS = 20_000;
let castStartTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * After a relaunch a Cast device can still be playing this queue, and once
 * Android's engine has URLs it loads its own paused one over it. So for a
 * paused queue they wait for the device to say what it plays. iOS waits in the
 * engine.
 */
const CAST_REATTACH_MS = 2_000;
let castReattachTimer: ReturnType<typeof setTimeout> | null = null;

function waitForCastDevice(): void {
  castReattachTimer = setTimeout(() => {
    castReattachTimer = null;
    supplyCastUrls(entryIdOf(player.displayedTrack));
  }, CAST_REATTACH_MS);
}

/**
 * Playback moved to or from a Cast device. It's the same play carrying on, so
 * the track keeps its position, as in a rebuilt queue. Back on the phone it
 * waits, paused, for a tap on play, unless the listener brought it back.
 */
function followCast(nowCasting: boolean): void {
  if (nowCasting === player.casting) return;
  const picked =
    castMove?.toDevice === nowCasting && Date.now() < castMove.until;
  if (picked) castMove = null;
  const playing = picked || (nowCasting && isPlaybackActive());
  player.casting = nowCasting;
  if (castReattachTimer) clearTimeout(castReattachTimer);
  castReattachTimer = null;
  if (IS_ANDROID && nowCasting && !playing) waitForCastDevice();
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
  clearTimeout(castStartTimer);
  if (nowCasting && playing)
    castStartTimer = setTimeout(checkCastStarted, CAST_START_TIMEOUT_MS);
  // The phone still has the volume from before the move.
  engineVolume = null;
  applyVolume();
  updatePrefetchWindow();
}

function checkCastStarted(): void {
  const device = castDeviceName;
  if (
    !device ||
    player.playbackState === "playing" ||
    player.playbackState === "paused"
  ) {
    return;
  }
  castFailedListeners.forEach((listener) => listener(device));
}

function supplyCastUrls(around: string | null): void {
  if (!player.casting || castReattachTimer) return;
  const tracks = castWindow(
    player.queueOrder,
    entryIndex(around),
    player.repeatMode === "all",
  );
  if (tracks.length === 0) return;
  void Cast.setCastUrls(
    Object.fromEntries(
      tracks.map((item) => [queueEntryId(item), castUrl(item)]),
    ),
  ).catch(() => {});
}

/**
 * Keep the device's queue filled as the queue moves and changes. Not while
 * it's stopped, when URLs would start the engine's old queue: the engine asks
 * for a new one's itself.
 */
function sendCastUrls(): void {
  if (player.playbackState !== "stopped")
    supplyCastUrls(entryIdOf(player.displayedTrack));
}

/** The engine asks for the playing track's URL, and gets its neighbors' too. */
function answerCastUrls([track]: TrackItem[]): void {
  if (track) supplyCastUrls(track.id);
}

/**
 * Starts Google's Cast SDK, if the listener turned Cast on. It rejoins a device
 * an earlier run left playing, so at launch, call it after the queue is back:
 * the engine can then tell which of its tracks the device is on.
 */
export async function lookForCastDevices(): Promise<void> {
  await playbackSettingsReady();
  if (!getPlaybackSettings().googleCast || !castCanReachServer()) return;
  await Cast.configure();
}

/**
 * iOS asks for the local network the first time it's turned on. Turning it off
 * stops a device that's playing, but the SDK stays loaded until the app closes.
 */
export async function setGoogleCast(on: boolean): Promise<void> {
  setPlaybackSettings({ googleCast: on });
  if (on) return lookForCastDevices();
  // Also for a device still connecting.
  await Cast.endCastSession();
  await stopCastDiscovery();
}

/** Hear the name of a Cast device that never started playing. Returns unsubscribe. */
export function onCastFailed(listener: Listener<string>): () => void {
  wireEngineEvents();
  castFailedListeners.add(listener);
  return function unsubscribe(): void {
    castFailedListeners.delete(listener);
  };
}

/**
 * A queued track as it plays from `engineUrl`, or from its file without one:
 * a converted file or stream shows its own format, and a track still waiting
 * for its conversion is marked so, rather than show the original's.
 */
function shownTrack(queued: PlayerTrack, engineUrl = ""): PlayerTrack {
  if (player.casting) {
    const conversion = castConversion(queued);
    return conversion
      ? {
          ...queued,
          audioFormat: TRANSCODE_OUTPUT[conversion.format].label,
          bitrateKbps: conversion.kbps,
        }
      : queued;
  }
  const url = engineUrl || localFilePath(queued);
  const converted = url
    ? (cachedTranscode(queued.id, url) ??
      savedTranscode(queued.id, url) ??
      conversionOfUrl(url))
    : undefined;
  // Online, Always Play Saved Copies off can pass a saved copy over. One
  // the engine already has stays named until the track ends.
  const shown =
    savedFilePath(queued.id) !== null &&
    savedCopyOf(queued, transcodeFor(queued)) === null &&
    !(url && isSavedFilePath(queued.id, url))
      ? { ...queued, savedCopyUnused: true as const }
      : queued;
  if (converted) {
    return {
      ...shown,
      audioFormat: TRANSCODE_OUTPUT[converted.format].label,
      bitrateKbps: converted.kbps,
    };
  }
  if (url || !transcodeFor(queued)) return shown;
  return player.skippedForConversion.has(
    `${player.currentPlaylistId}:${queueEntryId(queued)}`,
  )
    ? { ...queued, conversionFailed: true }
    : { ...queued, converting: true };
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
    shown.savedCopyUnused !== player.displayedTrack.savedCopyUnused
  ) {
    setDisplayedTrack(shown);
  }
}

/**
 * The queue's own item for an engine track, so listeners get back exactly
 * what the facade queued. Falls back to normalizing the engine's shape for
 * items the facade did not queue (a preview clip mid-transition).
 */
function asPlayerTrack(engineTrack: TrackItem): PlayerTrack {
  const queued = player.queueOrder[entryIndex(engineTrack.id)];
  if (queued) return shownTrack(queued, engineTrack.url);
  return {
    id: engineTrack.id,
    title: engineTrack.title,
    artist: engineTrack.artist,
    album: engineTrack.album,
    duration: engineTrack.duration,
    url: engineTrack.url,
    artwork: engineTrack.artwork ?? null,
    streamPath: null,
    coverPath: null,
    trackMbid: null,
    artistMbid: null,
    albumMbid: null,
    favorite: null,
  };
}

/**
 * Hear about every time a track starts, whether the player moved onto it or a
 * repeat looped it. Returns unsubscribe.
 */
export function onTrackStarted(listener: Listener<PlayerTrack>): () => void {
  wireEngineEvents();
  trackStartedListeners.add(listener);
  return function unsubscribe(): void {
    trackStartedListeners.delete(listener);
  };
}

/** Hear how far the current track has played. Returns unsubscribe. */
export function onProgress(listener: Listener<PlaybackProgress>): () => void {
  wireEngineEvents();
  progressListeners.add(listener);
  return function unsubscribe(): void {
    progressListeners.delete(listener);
  };
}

/** Hear what playback is doing each time the engine reports it. Returns unsubscribe. */
export function onPlaybackStateChange(
  listener: Listener<PlaybackState>,
): () => void {
  wireEngineEvents();
  playbackStateChangeListeners.add(listener);
  return function unsubscribe(): void {
    playbackStateChangeListeners.delete(listener);
  };
}

/** Hear about the engine giving up on a stream. Returns unsubscribe. */
export function onPlaybackFailed(listener: () => void): () => void {
  wireEngineEvents();
  playbackFailedListeners.add(listener);
  return function unsubscribe(): void {
    playbackFailedListeners.delete(listener);
  };
}

/**
 * Hear about a track skipped because Aurral couldn't convert it to the
 * profile's format. Returns unsubscribe.
 */
export function onConversionFailed(
  listener: Listener<ConversionFailure>,
): () => void {
  conversionFailedListeners.add(listener);
  return function unsubscribe(): void {
    conversionFailedListeners.delete(listener);
  };
}

const FAVORITE_STAR_ID = "favorite";

/** `trackId` is the queue entry's queueEntryId, as the engine knows it. */
export type FavoriteStar = { trackId: string; isFavorite: boolean };

let favoriteStarShown = false;
let favoriteStarChange: Promise<void> = Promise.resolve();
let favoriteStarPressWired = false;
const favoriteStarPressListeners = new Set<Listener<FavoriteStar>>();

/**
 * Fill or empty the iOS Lock Screen star for `star.trackId`, or hide it with
 * null. Call it per current track: the engine shows each track's last state.
 */
export function setLockScreenFavorite(star: FavoriteStar | null): void {
  if (!IS_IOS) return;
  if (star) {
    try {
      TrackPlayer.setNotificationButtonState({
        buttonId: FAVORITE_STAR_ID,
        trackIds: [star.trackId],
        isActive: star.isFavorite,
      });
    } catch {}
  }
  const shown = star !== null;
  if (shown === favoriteStarShown) return;
  favoriteStarShown = shown;
  // After the engine's first configure, and one at a time, so the last call
  // decides. The other settings stay as they were, but the buttons are
  // replaced whole, so CarPlay's are sent again with the star.
  favoriteStarChange = favoriteStarChange
    .then(configureEngine)
    .then(() =>
      TrackPlayer.configure({
        notificationButtons: {
          ios: {
            lockScreen: shown
              ? [{ id: FAVORITE_STAR_ID, command: "like", title: "Favorite" }]
              : [],
            carPlay: CARPLAY_BUTTONS,
          },
        },
      }),
    )
    .catch(() => {});
}

/**
 * Hear each tap on the star, already redrawn, and the state it gave. Put a
 * refused tap back with setLockScreenFavorite. Returns unsubscribe.
 */
export function onLockScreenFavoritePress(
  listener: Listener<FavoriteStar>,
): () => void {
  if (!favoriteStarPressWired) {
    favoriteStarPressWired = true;
    callbackManager.subscribeToNotificationButtonPress(
      (buttonId, track, event) => {
        if (buttonId !== FAVORITE_STAR_ID) return;
        const press = { trackId: track.id, isFavorite: !!event.isActive };
        favoriteStarPressListeners.forEach((each) => each(press));
      },
    );
  }
  favoriteStarPressListeners.add(listener);
  return function unsubscribe(): void {
    favoriteStarPressListeners.delete(listener);
  };
}

/**
 * Turn shuffle on or off. On randomizes the upcoming order and leaves what
 * already played — and what is playing — where it is. Off restores the
 * original album order. Either way the listener's own queue keeps its order
 * and plays next. Reordering in place keeps the current track playing;
 * rebuilding the playlist would restart it.
 *
 * Chained on the play queue for the same reason plays are: reordering a
 * playlist that a pending play is about to delete would land on the wrong one.
 */
export function setShuffle(on: boolean): Promise<void> {
  player.shuffleOn = on;
  notifyModesChanged();
  const run = player.lastPlay.then(function reorder(): Promise<void> {
    if (on) return shuffleUpcoming();
    return restoreOriginalOrder();
  });
  player.lastPlay = run.catch(() => {});
  return run;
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
function shuffled(items: PlayerTrack[]): PlayerTrack[] {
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

export async function setRepeatMode(mode: RepeatMode): Promise<void> {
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

/** Shuffle and repeat in CarPlay, Android Auto and Android's notification. */
const SHUFFLE_BUTTON = "car-shuffle";
const REPEAT_BUTTON = "car-repeat";
/** CarPlay draws these itself. */
const CARPLAY_BUTTONS: CarPlayButton[] = [
  { id: SHUFFLE_BUTTON, type: "shuffle" },
  { id: REPEAT_BUTTON, type: "repeat" },
];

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
    if (isActive !== player.shuffleOn) void setShuffle(isActive);
  } else if (buttonId === REPEAT_BUTTON && engineMode) {
    followRepeatMode(APP_REPEAT_MODE[engineMode]);
    // The engine took the mode, which a clip in the queue's place mustn't.
    player.repeatHeldOff = false;
    void followEngineRepeat().catch(() => {});
  } else if (buttonId === REPEAT_BUTTON && isActive !== undefined) {
    void setRepeatMode(isActive ? "all" : "off");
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

export async function previous(): Promise<void> {
  // A queue that played out keeps its scrubbed place here, not on the engine.
  if (
    player.endedAtQueueEnd &&
    currentPosition() >= RESTART_THRESHOLD_SECONDS
  ) {
    return seekTo(0);
  }
  if (player.casting && player.endedAtQueueEnd && player.displayedTrack) {
    return playQueueItem(queueEntryId(player.displayedTrack));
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
 * Move from a track that can't play offline to the nearest saved one in the
 * given direction, around the queue when it repeats. With none, the player
 * pauses where it is. `play` keeps a paused player paused. Chained on the
 * play queue, like a jump.
 */
function skipUnplayable(
  fromId: string,
  direction: 1 | -1,
  play: boolean,
): void {
  const run = player.lastPlay.then(async () => {
    const playlistId = player.currentPlaylistId;
    if (!playlistId) return;
    const target = nearestPlayable(fromId, direction);
    if (!target) {
      await TrackPlayer.pause();
      return;
    }
    await TrackPlayer.playSong(queueEntryId(target), playlistId);
    if (play) await TrackPlayer.play();
  });
  player.lastPlay = run.catch(() => {});
}

/**
 * A track saved after its queue was built still streams. When the connection
 * goes, the queue's saved tracks move to their files. The engine keeps the
 * one it's playing as it is, and loads the rest from the new URLs.
 */
function switchToLocalFiles(): void {
  const run = player.lastPlay.then(async () => {
    if (!player.currentPlaylistId) return;
    const local = player.queueOrder.filter(
      (item) =>
        queueEntryId(item) !== entryIdOf(player.displayedTrack) &&
        localFilePath(item) !== null,
    );
    if (local.length === 0) return;
    await TrackPlayer.updateTracks(local.map(toEngineTrack));
  });
  player.lastPlay = run.catch(() => {});
}

/**
 * A queued track whose file was just fetched plays from it, and one whose file
 * was evicted or cleared goes back to its stream. The engine keeps the track
 * it's playing as it is.
 */
function followCachedFiles(trackIds: string[]): void {
  const changed = new Set(trackIds);
  const run = player.lastPlay.then(async () => {
    if (!player.currentPlaylistId || !player.queueAlbumContext) return;
    const items = player.queueOrder.filter(
      (item) =>
        changed.has(item.id) &&
        queueEntryId(item) !== entryIdOf(player.displayedTrack),
    );
    if (items.length === 0) return;
    await TrackPlayer.updateTracks(items.map(toEngineTrack));
  });
  player.lastPlay = run.catch(() => {});
}

/** Keep playing the current track and select fresh sources for the rest. */
function refreshTranscoding(): void {
  if (
    queueMetered === isMetered() &&
    queueTranscoding === getPlaybackSettings().transcoding
  )
    return;
  notePlayer(`transcoding source changed metered=${isMetered()}`);
  const run = player.lastPlay.then(async () => {
    const qualityOf = (item: PlayerTrack) => {
      const request = transcodeFor(item);
      const saved = savedCopyOf(item, request) !== null;
      return `${request ? transcodeKey(request) : ""}:${saved}`;
    };
    const before = player.queueOrder.map(qualityOf);
    readQueueQuality();
    if (!player.currentPlaylistId) return;
    const changed = player.queueOrder.filter(
      (item, index) =>
        queueEntryId(item) !== entryIdOf(player.displayedTrack) &&
        before[index] !== qualityOf(item),
    );
    if (changed.length) {
      await TrackPlayer.updateTracks(changed.map(toEngineTrack));
      updatePrefetchWindow();
    }
  });
  player.lastPlay = run.catch(() => {});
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

export type PlayerStatus = {
  /** The id of the queued item that is loaded, or null when nothing is. */
  currentId: string | null;
  isPlaying: boolean;
  isBuffering: boolean;
  /**
   * Paused mid-item, so resume continues it. A finished item is not paused —
   * it sits stopped at its end, and resuming there produces silence. Reload
   * instead when every flag is false.
   */
  isPaused: boolean;
  /** How far through the item, from 0 to 1. Zero while the length is unknown. */
  progress: number;
};

export function usePlayerStatus(): PlayerStatus {
  const state = useNowPlaying();
  return {
    currentId: state.currentTrack?.id ?? null,
    isPlaying: state.currentState === "playing",
    isBuffering: state.currentState === "buffering",
    isPaused: state.currentState === "paused",
    progress:
      state.totalDuration > 0 ? state.currentPosition / state.totalDuration : 0,
  };
}

/*
 * The hooks below each subscribe to one kind of change. usePlayerStatus
 * re-renders its consumer on every progress tick; these do not. The player
 * bar and transport controls read track, state, queue, and modes, so a tick
 * only reaches the components that display progress.
 */

function makeSubscribe(listeners: Set<() => void>) {
  return function subscribe(onStoreChange: () => void): () => void {
    wireEngineEvents();
    listeners.add(onStoreChange);
    return function unsubscribe(): void {
      listeners.delete(onStoreChange);
    };
  };
}

const subscribeDisplayedTrack = makeSubscribe(displayedTrackListeners);
const subscribePlaybackState = makeSubscribe(playbackStateListeners);
const subscribeProgressTicks = makeSubscribe(progressTickListeners);
const subscribeQueueChanged = makeSubscribe(queueChangedListeners);
const subscribeModesChanged = makeSubscribe(modesChangedListeners);
const subscribeCast = makeSubscribe(castListeners);

const getDisplayedTrack = () => player.displayedTrack;
const getPlaybackState = () => player.playbackState;
const getProgressSnapshot = () => player.progressSnapshot;
const getQueueSnapshot = () => queueSnapshot;
const getHasQueue = () => hasQueue();
const getModesSnapshot = () => modesSnapshot;
const getCastDeviceNameSnapshot = () => castDeviceName;

/** The track the player is on. It stays visible after the queue runs out. */
export function useCurrentTrack(): PlayerTrack | null {
  return useSyncExternalStore(
    subscribeDisplayedTrack,
    getDisplayedTrack,
    getDisplayedTrack,
  );
}

/** What playback is doing. No re-render on progress ticks. */
export function usePlaybackState(): PlaybackState {
  return useSyncExternalStore(
    subscribePlaybackState,
    getPlaybackState,
    getPlaybackState,
  );
}

/** Position and duration, updated once a second. For progress displays only. */
export function useProgress(): TrackProgress {
  return useSyncExternalStore(
    subscribeProgressTicks,
    getProgressSnapshot,
    getProgressSnapshot,
  );
}

/** The queue in play order, with the id of the track the player is on. */
export function useQueue(): QueueSnapshot {
  return useSyncExternalStore(
    subscribeQueueChanged,
    getQueueSnapshot,
    getQueueSnapshot,
  );
}

/** True while anything is queued. Drives the player bar's visibility. */
export function useHasQueue(): boolean {
  return useSyncExternalStore(subscribeQueueChanged, getHasQueue, getHasQueue);
}

/** Shuffle and repeat, for the controls that toggle them. */
export function usePlayerModes(): PlayerModes {
  return useSyncExternalStore(
    subscribeModesChanged,
    getModesSnapshot,
    getModesSnapshot,
  );
}

/** Null while the phone plays. */
export function useCastDeviceName(): string | null {
  return useSyncExternalStore(
    subscribeCast,
    getCastDeviceNameSnapshot,
    getCastDeviceNameSnapshot,
  );
}

/**
 * True while the phone is connected to Android Auto, which plays the audio
 * whatever the phone's own route says. Always false on iOS, where CarPlay is
 * an audio route of its own.
 */
export function useAndroidAutoConnected(): boolean {
  return useSyncExternalStore(
    subscribeAndroidAuto,
    getAndroidAutoConnected,
    getAndroidAutoConnected,
  );
}

function subscribeAndroidAuto(onChange: () => void): () => void {
  if (!IS_ANDROID) return () => {};
  return callbackManager.subscribeToAndroidAutoConnection(onChange);
}

function getAndroidAutoConnected(): boolean {
  return IS_ANDROID && TrackPlayer.isAndroidAutoConnected();
}

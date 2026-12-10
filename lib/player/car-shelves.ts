import {
  PlayerQueue,
  TrackPlayer,
  type TrackItem,
} from "react-native-nitro-player";
import { configureEngine } from "@/lib/player/engine-setup";
import {
  currentPosition,
  entryIdOf,
  entryIndex,
  isPlaybackActive,
  player,
} from "@/lib/player/player-state";
import { engineTrackWithUrl } from "@/lib/player/track-sources";
import { queueEntryId, type PlayerTrack } from "@/lib/player/track-item";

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
 * Hand a car pick among the tracks the engine asks about to the queue. False
 * when there's none.
 */
export function handOffCarPicks(tracks: TrackItem[]): boolean {
  const picked = tracks.find(({ id }) => CAR_TRACK_ID.test(id));
  if (!picked) return false;
  // The engine asks again while a pick waits, such as on a second tap.
  if (!carPicksInFlight.has(picked.id)) void handOffCarPick(picked.id);
  return true;
}

/**
 * Follow the engine onto a track: true for a car pick, whose queue's place is
 * noted. Any other track ends that place, once no pick is on its way.
 */
export function followCarPick(engineTrackId: string): boolean {
  if (CAR_TRACK_ID.test(engineTrackId)) {
    noteCarPick();
    return true;
  }
  if (carPicksInFlight.size === 0) carPickFrom = null;
  return false;
}

/**
 * The engine playlists this run's shelves are on. One still being built would
 * read as a leftover, so this waits for it.
 */
export async function carShelfPlaylistIds(): Promise<Set<string>> {
  await Promise.all(carShelfBuilds);
  return new Set([...carShelves.values()].map(({ playlistId }) => playlistId));
}

/** At sign-out: a shelf still being built is thrown away. */
export function leaveCarShelfAccount(): void {
  carShelfAccount++;
}

/** Their playlists go with the engine's others. */
export function forgetCarShelves(): void {
  carShelves.clear();
}

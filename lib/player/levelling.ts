import { Equalizer, TrackPlayer } from "react-native-nitro-player";
import { IS_IOS } from "@/constants/platform";
import { isOffline } from "@/lib/offline/network";
import { savedLoudness } from "@/lib/offline/saved-library";
import {
  askLoudness,
  knownLoudness,
  levelingChoice,
  levelingGain,
  onLoudnessMeasured,
} from "@/lib/player/loudness";
import {
  getPlaybackSettings,
  onPlaybackSettingsChange,
  playbackSettingsReady,
} from "@/lib/player/playback-settings";
import { player, trackAfter } from "@/lib/player/player-state";
import { queueEntryId, type PlayerTrack } from "@/lib/player/track-item";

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

export function levelFromTheTop(): void {
  currentTrackHeard = false;
  applyVolume();
}

/** Undefined while Aurral hasn't said; null when there's nothing to level. */
function loudnessOf(item: PlayerTrack): number | null | undefined {
  if (!item.streamPath || item.isPreview) return null;
  return (
    savedLoudness(item.id) ??
    (typeof item.lufs === "number" && Number.isFinite(item.lufs)
      ? item.lufs
      : undefined) ??
    knownLoudness(item.streamPath)
  );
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
export function levelCurrentAndNext(): void {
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

/** The current track has played, so a measurement now waits for it to start again. */
export function markCurrentTrackHeard(): void {
  currentTrackHeard = true;
}

/** Set the volume again, as the engine may no longer have the one last set. */
export function resendVolume(): void {
  engineVolume = null;
  applyVolume();
}

/** Follow the levelling switches and Aurral's measurements. Called once. */
export function wireLevelling(): void {
  let leveling = getPlaybackSettings();
  onPlaybackSettingsChange((next) => {
    if (
      next.levelLoudTracks !== leveling.levelLoudTracks ||
      next.turnUpQuietTracks !== leveling.turnUpQuietTracks
    ) {
      leveling = next;
      followTurnUpSwitch();
      applyVolume();
      levelCurrentAndNext();
    }
  });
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
}

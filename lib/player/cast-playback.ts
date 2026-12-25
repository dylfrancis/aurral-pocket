import { Cast, type TrackItem } from "react-native-nitro-player";
import { IS_ANDROID } from "@/constants/platform";
import { castSmallerUrl, castUrl, castWindow } from "@/lib/player/cast";
import {
  castAvailable,
  castRouteDevice,
  closeCastRoute,
  openCastRoute,
  rerouteCast,
  routeCastUrls,
  setRelayToCastDevice,
} from "@/lib/player/cast-relay";
import {
  type CastQuality,
  getPlaybackSettings,
  playbackSettingsReady,
  setPlaybackSettings,
} from "@/lib/player/playback-settings";
import {
  entryIdOf,
  entryIndex,
  isPlaybackActive,
  player,
} from "@/lib/player/player-state";
import {
  castDevice,
  castFailedListeners,
  publishCastDevice,
} from "@/lib/player/player-store";
import {
  findPreviewSource,
  knownPreviewSource,
} from "@/lib/player/preview-sources";
import { queueEntryId } from "@/lib/player/track-item";
import { engineArtwork } from "@/lib/player/track-sources";
import { connectCastDevice, stopCastDiscovery } from "@/modules/cast-devices";

/*
 * Google Cast. The engine moves playback between the phone and the device and
 * keeps its controls and events, so the facade only supplies the device's URLs
 * and leaves out what belongs to the phone: its files, conversions and volume.
 */

/** The device the engine now plays on, for the controls. */
export function readCastDevice(): void {
  publishCastDevice(
    player.casting ? (Cast.getCastDeviceName() ?? "Cast device") : null,
  );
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
 * Playback moved to or from a Cast device, as the engine now says: whether
 * it plays on, and whether the listener picked the move. Null when it hasn't
 * moved.
 */
export function moveCast(
  nowCasting: boolean,
): { playing: boolean; picked: boolean } | null {
  if (nowCasting === player.casting) return null;
  const picked =
    castMove?.toDevice === nowCasting && Date.now() < castMove.until;
  if (picked) castMove = null;
  const playing = picked || (nowCasting && isPlaybackActive());
  player.casting = nowCasting;
  if (nowCasting) openCastRoute();
  else closeCastRoute();
  if (castReattachTimer) clearTimeout(castReattachTimer);
  castReattachTimer = null;
  if (IS_ANDROID && nowCasting && !playing) waitForCastDevice();
  clearTimeout(castStartTimer);
  if (nowCasting && playing)
    castStartTimer = setTimeout(checkCastStarted, CAST_START_TIMEOUT_MS);
  return { playing, picked };
}

function checkCastStarted(): void {
  const device = castDevice();
  if (
    !device ||
    player.playbackState === "playing" ||
    player.playbackState === "paused"
  ) {
    return;
  }
  castFailedListeners.emit(device);
}

function supplyCastUrls(around: string | null): void {
  if (!player.casting || castReattachTimer) return;
  const tracks = castWindow(
    player.queueOrder,
    entryIndex(around),
    player.repeatMode === "all",
  );
  if (tracks.length === 0) return;
  askForPreview(around);
  const ready = tracks.flatMap((item) => {
    const url = castUrl(item);
    return url === null
      ? []
      : {
          id: queueEntryId(item),
          url,
          smaller: castSmallerUrl(item),
          artwork: engineArtwork(item),
        };
  });
  if (ready.length === 0) return;
  const urls = routeCastUrls(ready);
  if (urls instanceof Promise) void urls.then(giveCastUrls);
  else giveCastUrls(urls);
}

/** Looks up what the device's current preview plays, then sends its URL. */
function askForPreview(entryId: string | null): void {
  const item = player.queueOrder[entryIndex(entryId)];
  if (!item?.isPreview || knownPreviewSource(item)) return;
  void findPreviewSource(item).then((source) => {
    if (source) supplyCastUrls(entryId);
  });
}

function giveCastUrls(urls: Record<string, string> | null): void {
  if (urls) void Cast.setCastUrls(urls).catch(() => {});
}

/**
 * Keep the device's queue filled as the queue moves and changes. Not while
 * it's stopped, when URLs would start the engine's old queue: the engine asks
 * for a new one's itself.
 */
export function sendCastUrls(): void {
  if (player.playbackState !== "stopped")
    supplyCastUrls(entryIdOf(player.displayedTrack));
}

/** The engine asks for the playing track's URL, and gets its neighbors' too. */
export function answerCastUrls([track]: TrackItem[]): void {
  if (track) supplyCastUrls(track.id);
}

/**
 * Starts Google's Cast SDK, if the listener turned Cast on. It rejoins a device
 * an earlier run left playing, so at launch, call it after the queue is back:
 * the engine can then tell which of its tracks the device is on.
 */
export async function lookForCastDevices(): Promise<void> {
  await playbackSettingsReady();
  if (!getPlaybackSettings().googleCast || !castAvailable()) return;
  await Cast.configure();
}

/** On a device playing, the songs after the current one follow it. */
export function setCastQuality(castQuality: CastQuality): void {
  setPlaybackSettings({ castQuality });
  if (player.casting) sendCastUrls();
}

/** On the device playing, only the songs after the current one follow it. */
export function setCastRelay(id: string, on: boolean): void {
  setRelayToCastDevice(id, on);
  if (!player.casting || castRouteDevice() !== id) return;
  rerouteCast();
  sendCastUrls();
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

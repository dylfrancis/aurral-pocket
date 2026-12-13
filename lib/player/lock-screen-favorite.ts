import {
  TrackPlayer,
  type AndroidNotificationButton,
  type LockScreenButton,
  type NotificationButtons,
} from "react-native-nitro-player";
// Internal to the engine; player.ts says why the facade reaches into it.
import { callbackManager } from "react-native-nitro-player/src/hooks/callbackManager";
import { IS_IOS } from "@/constants/platform";
import { createListeners } from "@/lib/listeners";
import {
  ANDROID_MODE_BUTTONS,
  CARPLAY_BUTTONS,
  configureEngine,
} from "@/lib/player/engine-setup";
import type { Listener } from "@/lib/player/player-store";

const FAVORITE_BUTTON_ID = "favorite";
/** iOS draws it as a star on the Lock Screen and in Control Center. */
const LOCK_SCREEN_STAR: LockScreenButton = {
  id: FAVORITE_BUTTON_ID,
  command: "like",
  title: "Favorite",
};
const ANDROID_HEART: AndroidNotificationButton = {
  id: FAVORITE_BUTTON_ID,
  title: "Favorite",
  icon: "heart",
  activeIcon: "heart_filled",
};

/** `trackId` is the queue entry's queueEntryId, as the engine knows it. */
export type LockScreenFavorite = { trackId: string; isFavorite: boolean };

let favoriteButtonShown = false;
let favoriteButtonChange: Promise<void> = Promise.resolve();
let favoritePressWired = false;
const favoritePressListeners = createListeners<[LockScreenFavorite]>();

/**
 * The engine replaces a platform's buttons whole, so the others are sent again
 * with the favorite. Android 13 and later show only the first two in the
 * notification, so the heart leaves Repeat to Android Auto's overflow menu.
 */
function favoriteButtons(shown: boolean): NotificationButtons {
  if (IS_IOS) {
    return {
      ios: {
        lockScreen: shown ? [LOCK_SCREEN_STAR] : [],
        carPlay: CARPLAY_BUTTONS,
      },
    };
  }
  return {
    android: shown
      ? [ANDROID_HEART, ...ANDROID_MODE_BUTTONS]
      : ANDROID_MODE_BUTTONS,
  };
}

/**
 * Fill or empty the favorite for `favorite.trackId` on the iOS Lock Screen or
 * Android's media controls, or hide it with null. Call it per current track:
 * the engine shows each track's last state.
 */
export function setLockScreenFavorite(
  favorite: LockScreenFavorite | null,
): void {
  if (favorite) {
    try {
      TrackPlayer.setNotificationButtonState({
        buttonId: FAVORITE_BUTTON_ID,
        trackIds: [favorite.trackId],
        isActive: favorite.isFavorite,
      });
    } catch {}
  }
  const shown = favorite !== null;
  if (shown === favoriteButtonShown) return;
  favoriteButtonShown = shown;
  // After the engine's first configure, and one at a time, so the last call
  // decides. The other settings stay as they were.
  favoriteButtonChange = favoriteButtonChange
    .then(configureEngine)
    .then(() =>
      TrackPlayer.configure({ notificationButtons: favoriteButtons(shown) }),
    )
    .catch(() => {});
}

/**
 * Hear each tap on the favorite, already redrawn, and the state it gave. Put a
 * refused tap back with setLockScreenFavorite. Returns unsubscribe.
 */
export function onLockScreenFavoritePress(
  listener: Listener<LockScreenFavorite>,
): () => void {
  if (!favoritePressWired) {
    favoritePressWired = true;
    callbackManager.subscribeToNotificationButtonPress(
      (buttonId, track, event) => {
        if (buttonId !== FAVORITE_BUTTON_ID) return;
        const press = { trackId: track.id, isFavorite: !!event.isActive };
        favoritePressListeners.emit(press);
      },
    );
  }
  return favoritePressListeners.add(listener);
}

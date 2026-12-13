import {
  TrackPlayer,
  type AndroidNotificationButton,
  type CarPlayButton,
} from "react-native-nitro-player";

/** Shuffle and repeat in CarPlay, Android Auto and Android's notification. */
export const SHUFFLE_BUTTON = "car-shuffle";
export const REPEAT_BUTTON = "car-repeat";
/** CarPlay draws these itself. */
export const CARPLAY_BUTTONS: CarPlayButton[] = [
  { id: SHUFFLE_BUTTON, type: "shuffle" },
  { id: REPEAT_BUTTON, type: "repeat" },
];
/** Android Auto and the media notification share these. */
export const ANDROID_MODE_BUTTONS: AndroidNotificationButton[] = [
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
];

let configureOnce: Promise<void> | null = null;
/**
 * The facade's button and track handlers. It hands them over as it loads, so
 * the app imports all of this through player.ts.
 */
let whenConfigured = (): void => {};

export function onEngineConfigured(handlers: () => void): void {
  whenConfigured = handlers;
}

export function configureEngine(): Promise<void> {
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
      android: ANDROID_MODE_BUTTONS,
    },
  }).then(() => whenConfigured());
  return configureOnce;
}

/** Whether the engine has been asked to configure, buttons and all. */
export function engineConfigureStarted(): boolean {
  return configureOnce !== null;
}

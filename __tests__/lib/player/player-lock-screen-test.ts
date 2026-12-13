jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));

import { IS_IOS } from "@/constants/platform";
import {
  onLockScreenFavoritePress,
  setLockScreenFavorite,
} from "@/lib/player/player";
import { TrackPlayer, type TrackItem } from "react-native-nitro-player";
import { callbackManager } from "react-native-nitro-player/src/hooks/callbackManager";

const player = TrackPlayer as jest.Mocked<typeof TrackPlayer>;
const manager = callbackManager as jest.Mocked<typeof callbackManager>;

const engineTrack: TrackItem = {
  id: "77",
  title: "Karma Police",
  artist: "Radiohead",
  album: "OK Computer",
  duration: 264,
  url: "http://server/api/library/stream/12/77?token=token",
};

/** The configures that change only the buttons, after the engine's first. */
function buttonConfigs() {
  return player.configure.mock.calls
    .map(([config]) => config)
    .filter((config) => Object.keys(config).join() === "notificationButtons");
}

const carPlay = [
  { id: "car-shuffle", type: "shuffle" },
  { id: "car-repeat", type: "repeat" },
];
const androidModes = [
  {
    id: "car-shuffle",
    title: "Shuffle",
    icon: "shuffle_off",
    activeIcon: "shuffle_on",
  },
  {
    id: "car-repeat",
    title: "Repeat",
    icon: "repeat_off",
    activeIcon: "repeat_all",
  },
];

it("shows the favorite once, sets each track's state on it, and hides it", async () => {
  setLockScreenFavorite({ trackId: "77", isFavorite: true });
  setLockScreenFavorite({ trackId: "78", isFavorite: false });
  setLockScreenFavorite(null);
  await new Promise((resolve) => setImmediate(resolve));

  // Android 13 shows the first two buttons, so the heart goes before Shuffle
  // and Repeat moves to Android Auto's overflow menu.
  expect(buttonConfigs()).toEqual(
    IS_IOS
      ? [
          {
            notificationButtons: {
              ios: {
                lockScreen: [
                  { id: "favorite", command: "like", title: "Favorite" },
                ],
                carPlay,
              },
            },
          },
          { notificationButtons: { ios: { lockScreen: [], carPlay } } },
        ]
      : [
          {
            notificationButtons: {
              android: [
                {
                  id: "favorite",
                  title: "Favorite",
                  icon: "heart",
                  activeIcon: "heart_filled",
                },
                ...androidModes,
              ],
            },
          },
          { notificationButtons: { android: androidModes } },
        ],
  );
  const favoriteStates = player.setNotificationButtonState.mock.calls.filter(
    ([state]) => state.buttonId === "favorite",
  );
  expect(favoriteStates).toEqual([
    [{ buttonId: "favorite", trackIds: ["77"], isActive: true }],
    [{ buttonId: "favorite", trackIds: ["78"], isActive: false }],
  ]);
});

it("passes on taps of the favorite alone, with the state they gave it", () => {
  const heard = jest.fn();
  const stop = onLockScreenFavoritePress(heard);
  // The car's buttons listen too, so take the favorite's own subscription.
  const [press] = manager.subscribeToNotificationButtonPress.mock.lastCall!;

  press("favorite", engineTrack, { isActive: true });
  press("shuffle", engineTrack, { isActive: true });
  stop();
  press("favorite", engineTrack, { isActive: false });

  expect(heard.mock.calls).toEqual([[{ trackId: "77", isFavorite: true }]]);
});

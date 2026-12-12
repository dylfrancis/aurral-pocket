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

jest.mock("@/hooks/use-color-scheme", () => ({
  useColorScheme: jest.fn(() => "dark"),
}));

// The swipe to skip needs a real gesture system, so the bar renders at rest
// here and the swipe itself is checked in use-swipe-to-skip-test.
jest.mock("react-native-reanimated", () => {
  const { View } = require("react-native");
  return {
    __esModule: true,
    default: { View },
    useReducedMotion: () => false,
    makeMutable: (initial: unknown) => {
      let current = initial;
      return { get: () => current, set: (next: unknown) => (current = next) };
    },
    useSharedValue: (initial: number) => {
      let current = initial;
      return { get: () => current, set: (next: number) => (current = next) };
    },
    useAnimatedStyle: (fn: () => object) => fn(),
  };
});
jest.mock("react-native-worklets", () => ({ scheduleOnRN: jest.fn() }));
jest.mock("react-native-gesture-handler", () => ({
  GestureDetector: ({ children }: any) => children,
  usePanGesture: () => ({}),
}));

const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useRouter: jest.fn(() => ({ push: mockPush })),
}));

import React from "react";
import {
  act,
  fireEvent,
  render as renderWithoutProviders,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MiniPlayer } from "@/components/player/MiniPlayer";
import {
  onTrackStarted,
  playItem,
  publishRemotePlayer,
  type RemotePlayer,
} from "@/lib/player/player";
import { PlayerQueue, TrackPlayer } from "react-native-nitro-player";
import { callbackManager } from "react-native-nitro-player/src/hooks/callbackManager";

const queue = PlayerQueue as jest.Mocked<typeof PlayerQueue>;
const player = TrackPlayer as jest.Mocked<typeof TrackPlayer>;
const manager = callbackManager as jest.Mocked<typeof callbackManager>;

const clip = {
  id: "preview-9",
  title: "Idioteque",
  artist: "Radiohead",
  album: "Kid A",
  duration: 0,
  url: "https://preview.example/9.mp3",
  artwork: null,
};

// The mini player warms the full player's cover color through a query.
function render(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return renderWithoutProviders(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

let engineStateChange: Parameters<typeof manager.subscribeToPlaybackState>[0];

beforeAll(() => {
  onTrackStarted(() => {})();
  engineStateChange = manager.subscribeToPlaybackState.mock.calls[0][0];
});

beforeEach(() => {
  jest.clearAllMocks();
  queue.createPlaylist.mockResolvedValue("playlist-1");
});

describe("MiniPlayer", () => {
  it("renders nothing before anything has played", async () => {
    const { toJSON } = await render(<MiniPlayer />);

    expect(toJSON()).toBeNull();
  });

  it("shows the current track and opens the player on tap", async () => {
    const { getByText, getByLabelText } = await render(<MiniPlayer />);
    await act(() => playItem(clip));

    expect(getByText("Idioteque")).toBeTruthy();
    expect(getByText("Radiohead")).toBeTruthy();

    await fireEvent.press(
      getByLabelText("Idioteque by Radiohead. Open the player."),
    );
    expect(mockPush).toHaveBeenCalledWith("/now-playing");
  });

  it("pauses when playing and resumes when paused", async () => {
    const { getByLabelText } = await render(<MiniPlayer />);
    await act(() => playItem(clip));

    await act(async () => {
      engineStateChange("playing", undefined);
    });
    await fireEvent.press(getByLabelText("Pause"));
    expect(player.pause).toHaveBeenCalledTimes(1);

    await act(async () => {
      engineStateChange("paused", undefined);
    });
    player.play.mockClear();
    await fireEvent.press(getByLabelText("Play"));
    expect(player.play).toHaveBeenCalledTimes(1);
  });

  it("skips to the next track from the bar", async () => {
    const { getByLabelText } = await render(<MiniPlayer />);
    await act(() => playItem(clip));

    await fireEvent.press(getByLabelText("Next track"));

    expect(player.skipToNext).toHaveBeenCalledTimes(1);
  });

  it("drops the labels in the compact layout", async () => {
    const { queryByText } = await render(<MiniPlayer compact />);
    await act(() => playItem(clip));

    expect(queryByText("Idioteque")).toBeNull();
  });
});

describe("MiniPlayer controlling another player", () => {
  const device = {
    clientId: "client-mac",
    writerId: "Aurral desktop 0f0f",
    name: "Aurral on Mac",
    kind: "desktop" as const,
    canSetVolume: true,
    volume: 1,
    reconnecting: false,
  };

  function control(overrides: Partial<RemotePlayer> = {}) {
    const track = {
      ...clip,
      streamPath: null,
      coverPath: null,
      trackMbid: null,
      artistMbid: null,
      albumMbid: null,
      favorite: null,
      queueId: "q1",
    };
    return act(async () =>
      publishRemotePlayer({
        device,
        track,
        playbackState: "playing",
        queue: { items: [track], currentId: "q1", album: null },
        modes: { shuffle: false, repeat: "off" },
        autoplay: true,
        anchor: { position: 0, duration: 30, at: Date.now(), playing: true },
        ...overrides,
      }),
    );
  }

  afterEach(() => act(async () => publishRemotePlayer(null)));

  it("names the player in place of the artist", async () => {
    const { getByText, queryByText, getByLabelText } = await render(
      <MiniPlayer />,
    );
    await control();

    expect(getByText("Idioteque")).toBeTruthy();
    expect(getByText("Aurral on Mac")).toBeTruthy();
    expect(queryByText("Radiohead")).toBeNull();
    expect(
      getByLabelText(
        "Idioteque by Radiohead. Playing on Aurral on Mac. Open the player.",
      ),
    ).toBeTruthy();
  });

  it("stays up while the player has nothing to play", async () => {
    const { getByText, getByLabelText } = await render(<MiniPlayer />);
    await control({
      track: null,
      playbackState: "stopped",
      queue: { items: [], currentId: null, album: null },
    });

    expect(getByText("Not Playing")).toBeTruthy();
    expect(getByText("Aurral on Mac")).toBeTruthy();
    await fireEvent.press(
      getByLabelText("Nothing is playing on Aurral on Mac. Open the player."),
    );
    expect(mockPush).toHaveBeenCalledWith("/now-playing");
  });
});

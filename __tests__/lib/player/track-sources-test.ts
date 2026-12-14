import { TrackPlayer } from "react-native-nitro-player";
import { player } from "@/lib/player/player-state";
import { playingStreamAhead } from "@/lib/player/track-sources";
import type { PlayerTrack } from "@/lib/player/track-item";

const engine = TrackPlayer as jest.Mocked<typeof TrackPlayer>;

function playedTo(position: number, duration: number) {
  player.lastProgress = {
    track: { id: "1" } as PlayerTrack,
    position,
    duration,
    seeked: false,
  };
}

afterEach(() => {
  player.lastProgress = null;
});

describe("the playing song's stream, for fetching ahead", () => {
  it.each([
    { case: "partway", position: 60, duration: 240, ahead: 12, seen: 12 },
    // Aurral's length and the engine's can differ by a second or two.
    {
      case: "to the song's end",
      position: 200,
      duration: 240,
      ahead: 38.5,
      seen: Infinity,
    },
    { case: "with no length yet", position: 0, duration: 0, ahead: 3, seen: 3 },
  ])(
    "reads what has arrived $case",
    async ({ position, duration, ahead, seen }) => {
      playedTo(position, duration);
      engine.getBufferedAhead.mockResolvedValueOnce(ahead);

      await expect(playingStreamAhead()).resolves.toBe(seen);
    },
  );
});

import { act, renderHook } from "@testing-library/react-native";
import { usePendingPlaylistAdds } from "@/hooks/flow/use-pending-playlist-adds";
import type { FlowJob } from "@/lib/types/flow";

function job(id: string, trackName: string): FlowJob {
  return {
    id,
    playlistType: "pl-1",
    artistName: "Artist",
    trackName,
    albumName: null,
    artistMbid: null,
    albumMbid: null,
    trackMbid: null,
    status: "pending",
    libraryOwned: false,
  };
}

const LISTED = [job("a", "Listed")];

function ids(jobs: FlowJob[]) {
  return jobs.map((entry) => entry.id);
}

describe("usePendingPlaylistAdds", () => {
  it("keeps a song however long the server takes to list it", async () => {
    jest.useFakeTimers();
    try {
      const { result } = await renderHook(() => usePendingPlaylistAdds(LISTED));

      await act(async () => result.current.add(job("adding-x", "Added")));
      await act(async () => jest.advanceTimersByTime(10 * 60_000));

      expect(ids(result.current.jobs)).toEqual(["a", "adding-x"]);
    } finally {
      jest.useRealTimers();
    }
  });

  it("lets go of a song the server lists under another title", async () => {
    const added = {
      ...job("adding-x", "Song (Remastered)"),
      trackMbid: "rec-1",
    };
    const { result, rerender } = await renderHook(
      (jobs: FlowJob[]) => usePendingPlaylistAdds(jobs),
      { initialProps: LISTED },
    );
    await act(async () => result.current.add(added));

    await rerender([...LISTED, { ...job("b", "Song"), trackMbid: "rec-1" }]);

    expect(ids(result.current.jobs)).toEqual(["a", "b"]);
    expect(result.current.isWaiting(added)).toBe(false);
  });
});

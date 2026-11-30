import {
  asQueueEntries,
  insertedAt,
  insertIndexAfter,
  withoutQueuedIds,
} from "@/lib/player/queue-edits";
import { queueEntryId } from "@/lib/player/track-item";
import type { PlayerTrack } from "@/lib/player/track-item";

function track(id: string): PlayerTrack {
  return {
    id,
    title: `Track ${id}`,
    artist: "Artist",
    album: "Album",
    duration: 0,
    url: `https://example.test/${id}`,
    artwork: null,
    streamPath: `/stream/${id}`,
    coverPath: null,
    trackMbid: null,
    artistMbid: null,
    albumMbid: null,
    favorite: null,
  };
}

const queue = [track("a"), track("b"), track("c")];

describe("withoutQueuedIds", () => {
  it("drops tracks the queue already holds", () => {
    const result = withoutQueuedIds([track("b"), track("d")], queue);
    expect(result.map((item) => item.id)).toEqual(["d"]);
  });

  it("keeps everything against an empty queue", () => {
    const items = [track("a"), track("b")];
    expect(withoutQueuedIds(items, [])).toEqual(items);
  });

  it("returns empty when every track is queued", () => {
    expect(withoutQueuedIds([track("a"), track("c")], queue)).toEqual([]);
  });

  it("keeps the first of a track repeated within the batch", () => {
    // A duplicate inside one insert would write the same engine id twice,
    // which makes playSong, remove, and reorder ambiguous afterwards.
    const result = withoutQueuedIds(
      [track("d"), track("e"), track("d")],
      queue,
    );
    expect(result.map((item) => item.id)).toEqual(["d", "e"]);
  });
});

describe("insertIndexAfter", () => {
  it("points right after the current track", () => {
    expect(insertIndexAfter(queue, "b")).toBe(2);
  });

  it("points past the end when the current track is last", () => {
    expect(insertIndexAfter(queue, "c")).toBe(3);
  });

  it("points at the front for an unknown id", () => {
    expect(insertIndexAfter(queue, "zz")).toBe(0);
  });

  it("points at the front for null", () => {
    expect(insertIndexAfter(queue, null)).toBe(0);
  });

  it("points right after a copy, not the song's first place", () => {
    const withCopy = [...queue, { ...track("a"), queueId: "a#2" }, track("d")];
    expect(insertIndexAfter(withCopy, "a#2")).toBe(4);
  });
});

describe("insertedAt", () => {
  it("inserts in the middle without touching the original", () => {
    const items = [track("x"), track("y")];
    const result = insertedAt(queue, items, 1);
    expect(result.map((item) => item.id)).toEqual(["a", "x", "y", "b", "c"]);
    expect(queue.map((item) => item.id)).toEqual(["a", "b", "c"]);
  });

  it("appends at the length index", () => {
    const result = insertedAt(queue, [track("x")], queue.length);
    expect(result.map((item) => item.id)).toEqual(["a", "b", "c", "x"]);
  });

  it("prepends at zero", () => {
    const result = insertedAt(queue, [track("x")], 0);
    expect(result.map((item) => item.id)).toEqual(["x", "a", "b", "c"]);
  });
});

describe("asQueueEntries", () => {
  it.each([
    ["takes a song the queue lacks as itself", ["d"], queue, ["d"]],
    ["takes a song the queue holds as a copy", ["b", "d"], queue, ["b#2", "d"]],
    [
      "numbers a song named more than once",
      ["d", "d", "d"],
      queue,
      ["d", "d#2", "d#3"],
    ],
    [
      "numbers past the copies already queued",
      ["b"],
      [...queue, { ...track("b"), queueId: "b#2" }],
      ["b#3"],
    ],
  ])("%s", (_, picks, held, expected) => {
    expect(asQueueEntries(picks.map(track), held).map(queueEntryId)).toEqual(
      expected,
    );
  });

  it("drops a copy's queue id where the song is free", () => {
    const [entry] = asQueueEntries([{ ...track("d"), queueId: "d#2" }], queue);
    expect(entry).toEqual(track("d"));
  });
});

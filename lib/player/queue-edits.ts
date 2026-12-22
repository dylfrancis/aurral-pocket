import { queueEntryId, type PlayerTrack } from "@/lib/player/track-item";

/*
 * The queue-edit arithmetic, kept apart from the facade so it can be tested
 * without the audio engine. The facade applies these results to the engine
 * playlist and to its own order arrays in lockstep.
 */

/**
 * Drop songs the queue already holds, and repeats within `items` itself, for
 * a station or Autoplay batch that should only bring new songs. A track list
 * that names the same song twice keeps its first position.
 */
export function withoutQueuedIds(
  items: PlayerTrack[],
  queue: PlayerTrack[],
): PlayerTrack[] {
  const queued = new Set(queue.map((item) => item.id));
  return items.filter((item) => {
    if (queued.has(item.id)) return false;
    queued.add(item.id);
    return true;
  });
}

/**
 * `items` ready to join `queue`. The engine addresses a track by its id —
 * playSong, reorder, remove — so one id must not appear twice in a playlist.
 * A song the queue already holds, or one `items` names twice, goes in as a
 * copy with a queue id of its own: "72", then "72#2", "72#3".
 */
export function asQueueEntries(
  items: PlayerTrack[],
  queue: PlayerTrack[],
): PlayerTrack[] {
  const taken = new Set(queue.map(queueEntryId));
  return items.map((item) => {
    let entry = item.id;
    for (let copy = 2; taken.has(entry); copy++) entry = `${item.id}#${copy}`;
    taken.add(entry);
    if (entry !== item.id) return { ...item, queueId: entry };
    if (item.queueId === undefined) return item;
    // A copy taken from another queue is the song itself here.
    const { queueId: _queueId, ...song } = item;
    return song;
  });
}

/**
 * The index right after the entry with `currentId`. An id the order does not
 * hold — including null — resolves to the front: the queue is about to play
 * from its head, so "next" means first.
 */
export function insertIndexAfter(
  order: PlayerTrack[],
  currentId: string | null,
): number {
  return order.findIndex((item) => queueEntryId(item) === currentId) + 1;
}

/** A copy of `order` with `items` inserted before position `index`. */
export function insertedAt(
  order: PlayerTrack[],
  items: PlayerTrack[],
  index: number,
): PlayerTrack[] {
  return [...order.slice(0, index), ...items, ...order.slice(index)];
}

/**
 * Who an upcoming track belongs to, in the order they play: the listener's own
 * queue, the rest of the album or playlist, then Autoplay.
 */
export type QueueSection = "added" | "source" | "autoplay";

function sectionOf(item: PlayerTrack): QueueSection {
  if (item.added) return "added";
  return item.autoplay ? "autoplay" : "source";
}

/** The entry as `section`'s; itself if it already is. */
export function inSection(
  item: PlayerTrack,
  section: QueueSection,
): PlayerTrack {
  if (sectionOf(item) === section) return item;
  const { added: _added, autoplay: _autoplay, ...song } = item;
  return section === "source" ? song : { ...song, [section]: true };
}

/** The listener's own queue: the added tracks still to come after `currentId`. */
export function addedAfter(
  order: PlayerTrack[],
  currentId: string | null,
): PlayerTrack[] {
  return order
    .slice(insertIndexAfter(order, currentId))
    .filter((item) => item.added);
}

/**
 * The end of the listener's own queue. Going back a track leaves that track
 * ahead of the added ones, so this counts from the last of them.
 */
export function addedEndIndex(
  order: PlayerTrack[],
  currentId: string | null,
): number {
  const after = insertIndexAfter(order, currentId);
  const lastAdded = order.findLastIndex((item) => item.added);
  return Math.max(after, lastAdded + 1);
}

/** A copy of `order` with the `added` tracks right after `currentId`. */
export function withAddedNext(
  order: PlayerTrack[],
  currentId: string | null,
  added: PlayerTrack[],
): PlayerTrack[] {
  const ids = new Set(added.map(queueEntryId));
  const rest = order.filter((item) => !ids.has(queueEntryId(item)));
  return insertedAt(rest, added, insertIndexAfter(rest, currentId));
}

/** The end of the album or playlist: before Autoplay's upcoming tracks. */
export function sourceEndIndex(
  order: PlayerTrack[],
  currentId: string | null,
): number {
  const after = insertIndexAfter(order, currentId);
  const autoplayAt = order.findIndex(
    (item, index) => index >= after && item.autoplay,
  );
  return autoplayAt < 0 ? order.length : autoplayAt;
}

/**
 * A copy of `order` with the entry `entryId` moved to just before the entry
 * `beforeId`, or to the end for null, as `section`'s. An id the order doesn't
 * hold returns `order` itself.
 */
export function movedBefore(
  order: PlayerTrack[],
  entryId: string,
  beforeId: string | null,
  section: QueueSection,
): PlayerTrack[] {
  const from = order.findIndex((item) => queueEntryId(item) === entryId);
  if (from < 0) return order;
  const rest = order.filter((_, index) => index !== from);
  const to =
    beforeId === null
      ? rest.length
      : rest.findIndex((item) => queueEntryId(item) === beforeId);
  if (to < 0) return order;
  return insertedAt(rest, [inSection(order[from], section)], to);
}

/**
 * After a move under shuffle, the entry keeps its place in the order unshuffle
 * restores, unless it changed sections. Then it goes to the end of the new one,
 * so it's still to come: left behind `currentId`, it would never play.
 */
export function movedAcrossSections(
  order: PlayerTrack[],
  entryId: string,
  section: QueueSection,
  currentId: string | null,
): PlayerTrack[] {
  const from = order.findIndex((item) => queueEntryId(item) === entryId);
  if (from < 0 || sectionOf(order[from]) === section) return order;
  const rest = order.filter((_, index) => index !== from);
  return insertedAt(
    rest,
    [inSection(order[from], section)],
    section === "added"
      ? addedEndIndex(rest, currentId)
      : sourceEndIndex(rest, currentId),
  );
}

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
 * Where a track added to the end of the queue goes: before the tracks
 * Autoplay queued after the current one, so the listener's own play first.
 */
export function endIndexBeforeAutoplay(
  order: PlayerTrack[],
  currentId: string | null,
): number {
  const after = insertIndexAfter(order, currentId);
  const autoplayAt = order.findIndex(
    (item, index) => index >= after && item.autoplay,
  );
  return autoplayAt < 0 ? order.length : autoplayAt;
}

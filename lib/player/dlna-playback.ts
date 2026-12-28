import { buildAuthenticatedUrl } from "@/lib/api/client";
import { notifyError } from "@/lib/feedback";
import { castCanReachServer, castUrl } from "@/lib/player/cast";
import {
  loadRenderer,
  seconds,
  seekRenderer,
  transport,
  type Renderer,
} from "@/lib/player/dlna";
import {
  loadMovedQueue,
  pauseHere,
  playerHere,
  resume,
  shuffled,
  type MovedQueue,
} from "@/lib/player/player";
import {
  castDevice,
  onPlaybackStateChange,
  publishRemotePlayer,
  shownPosition,
  tickRemoteProgress,
  type RemotePlayer,
} from "@/lib/player/player-store";
import { findPreviewSource } from "@/lib/player/preview-sources";
import {
  asQueueEntries,
  insertedAt,
  movedBefore,
  addedEndIndex,
  insertIndexAfter,
  inSection,
  movedAcrossSections,
} from "@/lib/player/queue-edits";
import {
  remoteRoute,
  setRemoteRoute,
  type RemoteRoute,
} from "@/lib/player/remote-route";
import { queueEntryId, type PlayerTrack } from "@/lib/player/track-item";

let active: ReturnType<typeof session> | null = null;

export async function connectDlna(device: Renderer) {
  const here = playerHere();
  if (
    active ||
    remoteRoute() ||
    castDevice() ||
    !castCanReachServer() ||
    !here.album ||
    !here.items[here.currentIndex]
  )
    return false;
  const playing =
    here.playbackState === "playing" || here.playbackState === "buffering";
  const queue = { ...here, album: here.album, play: playing };
  const next = session(device, queue);
  active = next;
  setRemoteRoute(next.route);
  try {
    await next.start();
    return true;
  } catch {
    if (active === next) {
      next.close();
      if (playing) await resume().catch(() => {});
    }
    return false;
  }
}

export async function leaveDlna() {
  await active?.leave();
}

// AVTransport holds one song. Keep queue edits and the playhead here and hand
// the resulting queue back to the phone when the listener switches back.
function session(device: Renderer, q: MovedQueue) {
  const identity = {
    dlna: device,
    name: device.name,
    writerId: device.endpoint,
    clientId: null,
    kind: "mobile" as const,
    canSetVolume: false,
    volume: 0,
    reconnecting: false,
  };
  let view: RemotePlayer;
  let timer: ReturnType<typeof setInterval> | undefined;
  let unsubscribe: (() => void) | undefined;
  let closed = false;
  let loaded = false;
  let uri = "";
  let busy = Promise.resolve();
  let pending = 0;
  let failures = 0;
  let started = false;
  let waiting = 0;
  const current = () => q.items[q.currentIndex];
  const indexOf = (id: string) =>
    q.items.findIndex((t) => queueEntryId(t) === id);
  const stop = () => transport(device, "Stop").catch(() => null);

  function show(position: number, duration = current().duration) {
    if (closed) return;
    view = {
      device: identity,
      track: current(),
      queue: {
        items: q.items,
        album: q.album,
        currentId: queueEntryId(current()),
      },
      modes: { shuffle: q.shuffle, repeat: q.repeat },
      autoplay: false,
      playbackState: q.play ? "playing" : "paused",
      anchor: { position, duration, playing: q.play, at: Date.now() },
    };
    publishRemotePlayer(view);
  }

  function close() {
    if (closed) return;
    closed = true;
    clearInterval(timer);
    unsubscribe?.();
    active = null;
    if (remoteRoute() === route) {
      setRemoteRoute(null);
      publishRemotePlayer(null);
    }
  }

  function run(work: () => Promise<void>) {
    pending++;
    busy = busy
      .then(async () => {
        if (!closed) await work();
      })
      .catch(() => {
        if (!closed) notifyError("DLNA device couldn’t complete the request");
      })
      .finally(() => {
        pending--;
      });
    return busy;
  }

  async function load(index: number, play = true, position = 0, queue = q) {
    const item = queue.items[index];
    if (!item || closed) return;
    if (item.isPreview) await findPreviewSource(item);
    const source = item.streamPath
      ? { ...item, url: buildAuthenticatedUrl(item.streamPath) ?? "" }
      : item;
    const url = castUrl(source);
    if (!url || !castCanReachServer() || closed) throw new Error("No stream");
    if (loaded) {
      await stop();
      q.play = false;
      show(0);
    }
    if (closed) return;
    loaded = false;
    uri = await loadRenderer(device, item, url);
    if (closed) return;
    loaded = true;
    started = false;
    waiting = 0;
    q = queue;
    q.currentIndex = index;
    q.play = false;
    show(position);
    if (play) await playAt(position);
  }

  async function playAt(position: number) {
    await transport(device, "Play", { Speed: "1" });
    if (closed) {
      await stop();
      return;
    }
    q.play = true;
    started = true;
    if (position > 0) {
      try {
        await seekRenderer(device, position);
      } catch {
        position = 0;
        notifyError("This device started the song from the beginning");
      }
    }
    show(position);
  }

  async function advance(ended = false) {
    const index =
      ended && q.repeat === "one" ? q.currentIndex : q.currentIndex + 1;
    if (index < q.items.length) await load(index);
    else if (q.repeat === "all") await load(0);
    else if (ended) {
      loaded = false;
      q.play = false;
      show(0);
    }
  }

  async function poll() {
    if (!loaded) return;
    try {
      const state = (await transport(device, "GetTransportInfo"))(
        "CurrentTransportState",
      );
      if (closed) return;
      if (
        q.play &&
        state !== "PLAYING" &&
        state !== "PAUSED_PLAYBACK" &&
        ++waiting >= 5
      ) {
        close();
        notifyError("The DLNA device couldn’t start playback");
        return;
      }
      if (state === "STOPPED" || state === "NO_MEDIA_PRESENT") {
        if (started && q.play) {
          const { duration } = view.anchor;
          const ended = !duration || shownPosition() >= duration - 3;
          if (!ended && waiting < 3) return;
          q.play = false;
          loaded = false;
          show(0);
          if (ended)
            await advance(true).catch(() =>
              notifyError("Couldn’t load the next song on DLNA"),
            );
          else notifyError("Playback stopped on the DLNA device");
        }
        return;
      }
      if (state !== "PLAYING" && state !== "PAUSED_PLAYBACK") return;
      const position = await transport(device, "GetPositionInfo");
      if (closed) return;
      const track = position("TrackURI");
      if (track && track !== "NOT_IMPLEMENTED" && track !== uri) {
        close();
        notifyError("Another track is playing on the DLNA device");
        return;
      }
      failures = 0;
      waiting = 0;
      q.play = state === "PLAYING";
      started = true;
      show(
        seconds(position("RelTime")) ?? shownPosition(),
        seconds(position("TrackDuration")) || current().duration,
      );
    } catch {
      if (++failures >= 3) {
        close();
        notifyError("Lost connection to the DLNA device");
      }
    }
  }

  // Serialize taps made while SetAVTransportURI and the initial seek are in flight.
  function start() {
    busy = begin();
    return busy;
  }

  async function begin() {
    await pauseHere();
    await load(q.currentIndex, q.play, q.position);
    if (closed) throw new Error("Disconnected");
    unsubscribe = onPlaybackStateChange((state) => {
      if (state === "playing") {
        close();
        void stop();
      }
    });
    let ticks = 0;
    timer = setInterval(() => {
      tickRemoteProgress();
      if (++ticks % 2 === 0 && !pending) void run(poll);
    }, 1000);
  }

  function edit(items: PlayerTrack[]) {
    const track = current();
    const index = items.findIndex(
      (t) => queueEntryId(t) === queueEntryId(track),
    );
    if (index < 0) return;
    q.items = items;
    q.currentIndex = index;
    const byId = new Map(items.map((item) => [queueEntryId(item), item]));
    q.original = q.original.flatMap(
      (item) => byId.get(queueEntryId(item)) ?? [],
    );
    show(shownPosition());
  }
  const unsupported = async () => {
    notifyError("Unavailable while playing on DLNA");
  };
  const route: RemoteRoute = {
    disconnectOutput() {
      close();
      if (loaded) void stop();
    },
    togglePlayback: () => (q.play ? route.pause() : route.resume()),
    pause: () =>
      run(async () => {
        if (!q.play) return;
        await transport(device, "Pause");
        q.play = false;
        show(shownPosition());
      }),
    resume: () =>
      run(async () => {
        if (q.play) return;
        if (!loaded) await load(q.currentIndex);
        else if (started) {
          await transport(device, "Play", { Speed: "1" });
          q.play = true;
          show(shownPosition());
        } else await playAt(shownPosition());
      }),
    seekTo: (position) =>
      run(async () => {
        if (started) await seekRenderer(device, position);
        show(position);
      }),
    next: () => run(() => advance()),
    previous: () =>
      run(() =>
        load(
          shownPosition() > 3
            ? q.currentIndex
            : Math.max(0, q.currentIndex - 1),
        ),
      ),
    playQueueItem: (id) => run(() => load(indexOf(id))),
    setRepeatMode: (mode) =>
      run(async () => {
        q.repeat = mode;
        show(shownPosition());
      }),
    setShuffle: (on) =>
      run(async () => {
        q.shuffle = on;
        const after = q.currentIndex + 1;
        edit(
          on
            ? [...q.items.slice(0, after), ...shuffled(q.items.slice(after))]
            : q.original,
        );
      }),
    play: async (items, id, album, shuffle) => {
      let ok = false;
      await run(async () => {
        const entries = asQueueEntries(items, []);
        const index = entries.findIndex((t) => t.id === id);
        if (index < 0) return;
        const mix = shuffle ?? q.shuffle;
        const order = mix
          ? [entries[index], ...shuffled(entries.filter((_, i) => i !== index))]
          : entries;
        const replacement = {
          ...q,
          items: order,
          original: entries,
          album,
          shuffle: mix,
          station: null,
        };
        await load(mix ? 0 : index, true, 0, replacement);
        ok = true;
      });
      return ok;
    },
    queue: async (items, album, where) => {
      await run(async () => {
        const entries = asQueueEntries(items, q.items).map((item) =>
          inSection(item, "added"),
        );
        const insert = where === "next" ? insertIndexAfter : addedEndIndex;
        const id = queueEntryId(current());
        q.original = insertedAt(q.original, entries, insert(q.original, id));
        edit(insertedAt(q.items, entries, insert(q.items, id)));
      });
      return items.length;
    },
    removeFromQueue: (ids) =>
      run(async () =>
        edit(
          q.items.filter(
            (t, i) => i === q.currentIndex || !ids.includes(queueEntryId(t)),
          ),
        ),
      ),
    clearFromQueue: (ids) => route.removeFromQueue(ids),
    moveInQueue: (id, before, section) =>
      run(async () => {
        if (
          indexOf(id) <= q.currentIndex ||
          (before !== null && indexOf(before) <= q.currentIndex)
        )
          return;
        q.original = q.shuffle
          ? movedAcrossSections(
              q.original,
              id,
              section,
              queueEntryId(current()),
            )
          : movedBefore(q.original, id, before, section);
        edit(movedBefore(q.items, id, before, section));
      }),
    setAutoplay: unsupported,
    playClip: unsupported,
    playInPlaceOfQueue: unsupported,
    startRadio: async () => {
      await unsupported();
      return "offline";
    },
    returnToQueue: async () => {},
    clipInPlaceOfQueue: () => null,
  };
  return {
    route,
    start,
    close,
    leave: () =>
      run(async () => {
        const position = shownPosition();
        if (loaded) {
          try {
            await transport(device, "Stop");
          } catch {
            q.play = false;
            notifyError(
              "Couldn’t stop the DLNA device. Check the speaker before resuming.",
            );
          }
        }
        if (closed) return;
        close();
        await loadMovedQueue({ ...q, position }).catch(() =>
          notifyError("Couldn’t resume on this phone"),
        );
      }),
  };
}

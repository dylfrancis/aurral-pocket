/**
 * A stand-in for the system-downloads module, Android's DownloadManager.
 * Each download it's handed joins the fake file system's `downloads`. As on a
 * phone, its downloads outlive a restart, until `resetFakeSystemDownloads()`,
 * and only the latest run hears one end, a moment later.
 */
import type {
  SystemDownload,
  SystemDownloadsModule,
} from "@/modules/system-downloads";
import { downloads, writeFakeFile } from "@/test-support/expo-file-system";

type Entry = SystemDownload & { onRemove: () => void };

type SystemState = {
  entries: Map<number, Entry>;
  nextId: number;
  emit: (id: number, event?: SystemEvent) => void;
};

type SystemEvent = "onComplete" | "onRetrying";

/** A download an earlier run started, which a test settles by hand. */
export type Leftover = {
  finish: (bytes: number) => void;
  fail: (message: string) => void;
};

export type FakeSystemDownloads = SystemDownloadsModule & {
  /** Puts a download from an earlier run in the system's list. */
  leftover: (
    destination: string,
    status: SystemDownload["status"],
    options?: { bytes?: number; key?: string },
  ) => Leftover;
  /** Says no server can be reached, as for one at home on Android 17. */
  putServersOutOfReach: () => void;
  /** Every download going fails a try and waits for the next, with `bytes` so far. */
  getStuck: (bytes?: number) => void;
};

const globals = globalThis as { fakeSystemDownloads?: SystemState };

function systemState(): SystemState {
  globals.fakeSystemDownloads ??= {
    entries: new Map(),
    nextId: 1,
    emit: () => {},
  };
  return globals.fakeSystemDownloads;
}

export function resetFakeSystemDownloads(): void {
  delete globals.fakeSystemDownloads;
}

export function createFakeSystemDownloads(): FakeSystemDownloads {
  const { entries } = systemState();
  const listeners = new Map<
    (event: { id: number }) => void,
    Set<SystemEvent>
  >();
  let reachesServers = true;
  systemState().emit = (id, event = "onComplete") =>
    queueMicrotask(() =>
      listeners.forEach((events, listener) => {
        if (events.has(event)) listener({ id });
      }),
    );

  function add(
    destination: string,
    status: SystemDownload["status"],
    key: string,
  ) {
    const entry: Entry = {
      id: systemState().nextId++,
      destination,
      key,
      status,
      reason: 0,
      bytes: 0,
      onRemove: () => {},
    };
    entries.set(entry.id, entry);
    const settle = (change: Partial<Entry>) => {
      if (!entries.has(entry.id)) return;
      Object.assign(entry, change);
      systemState().emit(entry.id);
    };
    const controls: Leftover = {
      finish: (bytes) => settle({ status: "successful", bytes }),
      fail: (message) => {
        const status = /\b(\d{3})\b/.exec(message);
        settle({ status: "failed", reason: status ? Number(status[1]) : 1000 });
      },
    };
    return { entry, controls };
  }

  const view = (entry: Entry): SystemDownload => ({
    id: entry.id,
    destination: entry.destination,
    key: entry.key,
    status: entry.status,
    reason: entry.reason,
    bytes: entry.bytes,
  });

  return {
    isAvailable: () => true,
    canReachAsync: async () => reachesServers,
    async enqueueAsync(url, headers, destination, _title, allowMetered, key) {
      const { entry, controls } = add(destination, "pending", key);
      const download = {
        url,
        destination,
        headers,
        sessionType: "background" as const,
        allowMetered,
        cancelled: false,
        ...controls,
      };
      // Removing a failed or whole download only tidies up.
      entry.onRemove = () => {
        if (entry.status !== "failed" && entry.status !== "successful") {
          download.cancelled = true;
        }
      };
      downloads.push(download);
      return entry.id;
    },
    listAsync: async () => [...entries.values()].map(view),
    async statusAsync(id) {
      const entry = entries.get(id);
      return entry ? view(entry) : null;
    },
    async finishAsync(id) {
      const entry = entries.get(id);
      if (entry?.status !== "successful") {
        throw new Error(`Download ${id} isn't whole`);
      }
      writeFakeFile(entry.destination, entry.bytes);
      entries.delete(id);
      return entry.bytes;
    },
    async removeAsync(ids) {
      for (const id of ids) {
        entries.get(id)?.onRemove();
        entries.delete(id);
      }
    },
    sweepIncomingAsync: async () => {},
    addListener(event, listener) {
      const events = listeners.get(listener) ?? new Set();
      listeners.set(listener, events.add(event));
      return { remove: () => events.delete(event) };
    },
    putServersOutOfReach() {
      reachesServers = false;
    },
    getStuck(bytes = 0) {
      for (const entry of entries.values()) {
        if (entry.status === "failed" || entry.status === "successful")
          continue;
        // DownloadManager.PAUSED_WAITING_TO_RETRY
        Object.assign(entry, { status: "paused", reason: 1, bytes });
        systemState().emit(entry.id, "onRetrying");
      }
    },
    leftover(destination, status, { bytes = 0, key = "" } = {}) {
      const { entry, controls } = add(destination, status, key);
      entry.bytes = bytes;
      return controls;
    },
  };
}

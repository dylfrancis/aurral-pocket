import { CryptoDigestAlgorithm, digestStringAsync } from "expo-crypto";
import { File } from "expo-file-system";
import type { EventSubscription } from "expo-modules-core";
import { fetch } from "expo/fetch";
import { AppState } from "react-native";
import { createListeners } from "@/lib/listeners";
import { timeoutSignal } from "@/lib/timeout-signal";
import { originOf } from "@/lib/url";
import SystemDownloads, {
  type SystemDownload,
  type SystemDownloadsModule,
} from "@/modules/system-downloads";

/**
 * Android's DownloadManager, shaped like expo-file-system's download task.
 * Its downloads outlive Pocket, so one an earlier run started is taken back by
 * its destination. It keeps each URL, token included, until the download
 * ends; Pocket keeps only a digest of what each was asked with.
 *
 * It connects as itself rather than as Pocket, so there are servers Pocket
 * plays from that it can't reach. From Android 17 on that's any on the same
 * network as the phone. It doesn't say so, and retries for minutes before it
 * fails. Those servers' files are left to Pocket's own downloader.
 */

export type SystemDownloadTask = {
  downloadAsync(): Promise<File | null>;
  cancel(): void;
  release(): void;
};

const checks = new Map<number, () => void>();
let listening: EventSubscription | null = null;
let available: boolean | null = null;
/** Downloads from an earlier run, by destination, until a save takes each. */
const leftovers = new Map<string, SystemDownload>();
/** The last `checkSystemDownloads` answer. */
let reachesServer = true;
/** Origins found out of its reach this run, which the check didn't foresee. */
const outOfReach = new Set<string>();
const outOfReachListeners = createListeners();
/** By origin, so a batch that gets stuck together asks once. */
const answersAsked = new Map<string, Promise<boolean>>();

/** DownloadManager.PAUSED_WAITING_TO_RETRY: it couldn't connect, or was told to come back. */
const PAUSED_WAITING_TO_RETRY = 1;
const ANSWER_TIMEOUT_MS = 10_000;

/** Checked once a run; a download the system turns away rules it out too. */
function systemDownloadsAvailable(): boolean {
  if (available === null) {
    try {
      available = SystemDownloads?.isAvailable() ?? false;
    } catch {
      available = false;
    }
  }
  return available;
}

/**
 * Whether files go to DownloadManager, as `checkSystemDownloads` last found.
 * A phone that moves between networks can get another answer.
 */
export function systemDownloadsUsable(): boolean {
  return systemDownloadsAvailable() && reachesServer;
}

export async function checkSystemDownloads(url: string): Promise<void> {
  if (!SystemDownloads || !systemDownloadsAvailable()) return;
  reachesServer =
    !outOfReach.has(originOf(url)) &&
    (await SystemDownloads.canReachAsync(url).catch(() => true));
}

/**
 * Hear that DownloadManager can't reach a server Pocket can, so what it was
 * handed won't come. Returns unsubscribe.
 */
export function onSystemDownloadsOutOfReach(listener: () => void): () => void {
  return outOfReachListeners.add(listener);
}

/** Whether the server has an answer for Pocket, other than to come back later. */
function answersPocket(
  url: string,
  headers: Record<string, string>,
): Promise<boolean> {
  const origin = originOf(url);
  const asked = answersAsked.get(origin);
  if (asked) return asked;
  const timeout = timeoutSignal(ANSWER_TIMEOUT_MS);
  const answer = fetch(url, {
    headers: { ...headers, Range: "bytes=0-0" },
    signal: timeout.signal,
  })
    .then(async ({ body, status }) => {
      // A server that ignores the range sends the whole file.
      await body?.cancel().catch(() => {});
      return status !== 429 && status < 500;
    })
    .catch(() => false)
    .finally(() => {
      timeout.clear();
      answersAsked.delete(origin);
    });
  answersAsked.set(origin, answer);
  return answer;
}

/**
 * A download that will be tried again is waiting out a server that's down,
 * which DownloadManager does well, or can't get to one that's up. One with
 * some of its file did get there.
 */
async function checkReach(
  url: string,
  headers: Record<string, string>,
  bytes: number,
): Promise<void> {
  await checkSystemDownloads(url);
  if (reachesServer && bytes === 0 && (await answersPocket(url, headers))) {
    outOfReach.add(originOf(url));
    reachesServer = false;
  }
  if (!reachesServer) outOfReachListeners.emit();
}

function listen(native: SystemDownloadsModule): void {
  if (listening) return;
  const recheck = (event: { id: number }) => checks.get(event.id)?.();
  listening = native.addListener("onComplete", recheck);
  native.addListener("onRetrying", recheck);
  // A missed broadcast would leave a save waiting, so coming back to the app
  // checks again.
  AppState.addEventListener("change", (state) => {
    if (state === "active") checks.forEach((check) => check());
  });
}

function keyOf(
  url: string,
  headers: Record<string, string>,
  allowMetered: boolean,
): Promise<string> {
  const asked = JSON.stringify([
    url,
    Object.entries(headers).sort(),
    allowMetered,
  ]);
  return digestStringAsync(CryptoDigestAlgorithm.SHA256, asked);
}

/** Worded as expo-file-system words a failure, so `httpStatusOf` reads both. */
function failureOf(download: SystemDownload): string {
  return download.reason >= 100 && download.reason < 600
    ? `HTTP ${download.reason}`
    : `DownloadManager error ${download.reason}`;
}

/** Callers check `systemDownloadsUsable()` or `hasWholeSystemDownload()` first. */
export function createSystemDownloadTask(
  url: string,
  destination: File,
  options: {
    headers: Record<string, string>;
    title: string | null;
    allowMetered: boolean;
  },
): SystemDownloadTask {
  const native = SystemDownloads!;
  let startedId: number | null = null;
  let whole = false;
  let cancelled = false;
  let stop: ((error: Error) => void) | null = null;
  let check: (() => void) | null = null;

  async function takeOrEnqueue(): Promise<number> {
    const key = await keyOf(url, options.headers, options.allowMetered);
    const leftover = leftovers.get(destination.uri);
    leftovers.delete(destination.uri);
    // A whole file is taken whatever it was asked with. One still going is
    // taken only if it was asked with the same token, headers and Wi-Fi Only.
    if (
      leftover &&
      (leftover.status === "successful" ||
        (leftover.status !== "failed" && leftover.key === key))
    ) {
      return leftover.id;
    }
    if (leftover) await native.removeAsync([leftover.id]);
    try {
      return await native.enqueueAsync(
        url,
        options.headers,
        destination.uri,
        options.title,
        options.allowMetered,
        key,
      );
    } catch (error) {
      // The next try goes through Pocket's own downloader.
      available = false;
      throw error;
    }
  }

  return {
    async downloadAsync() {
      listen(native);
      const downloadId = await takeOrEnqueue();
      startedId = downloadId;
      if (cancelled) {
        await native.removeAsync([downloadId]);
        throw new Error("The download was cancelled");
      }
      return new Promise<File | null>((resolve, reject) => {
        stop = reject;
        check = () => {
          if (whole) return;
          void native.statusAsync(downloadId).then((download) => {
            if (whole) return;
            if (!download) {
              reject(new Error("The download was removed"));
            } else if (download.status === "successful") {
              whole = true;
              native.finishAsync(downloadId).then(
                () => resolve(new File(destination.uri)),
                (error) => {
                  void native.removeAsync([downloadId]);
                  reject(error);
                },
              );
            } else if (download.status === "failed") {
              void native.removeAsync([downloadId]);
              reject(new Error(failureOf(download)));
            } else if (
              download.status === "paused" &&
              download.reason === PAUSED_WAITING_TO_RETRY
            ) {
              void checkReach(url, options.headers, download.bytes);
            }
          }, reject);
        };
        checks.set(downloadId, check);
        check();
      }).finally(() => checks.delete(downloadId));
    },
    cancel() {
      if (whole) return;
      if (startedId === null) {
        cancelled = true;
        return;
      }
      const downloadId = startedId;
      // The file can be whole before its broadcast is heard. Then it's moved
      // in, and the save queue decides whether to keep it.
      void native
        .statusAsync(downloadId)
        .catch(() => null)
        .then((download) => {
          if (download?.status === "successful") {
            check?.();
            return;
          }
          native.removeAsync([downloadId]).catch(() => {});
          stop?.(new Error("The download was cancelled"));
        });
    },
    release() {},
  };
}

/**
 * Picks up the downloads an earlier run started. One whose destination no
 * save still waits for is removed, as is any second one for a destination.
 */
export async function takeSystemDownloads(
  wanted: (destination: string) => boolean,
): Promise<void> {
  if (!SystemDownloads) return;
  try {
    const dropped: number[] = [];
    const downloads = await SystemDownloads.listAsync();
    // Newest first, so a destination keeps its latest download.
    for (const download of downloads.sort((a, b) => b.id - a.id)) {
      if (
        wanted(download.destination) &&
        !leftovers.has(download.destination)
      ) {
        leftovers.set(download.destination, download);
      } else {
        dropped.push(download.id);
      }
    }
    await SystemDownloads.removeAsync(dropped);
  } catch {}
}

/** Whether an earlier run's download for this destination came whole. */
export function hasWholeSystemDownload(destination: File): boolean {
  return leftovers.get(destination.uri)?.status === "successful";
}

/** Deletes parts the system left on an SD card that was out. */
export function sweepSystemDownloads(): void {
  SystemDownloads?.sweepIncomingAsync().catch(() => {});
}

/** Removes what an earlier run left unfinished, for Pocket to save itself. */
export function forgetUnfinishedSystemDownloads(): void {
  forgetSystemDownloads(
    (destination) => leftovers.get(destination)?.status === "successful",
  );
}

/** Removes the earlier run's downloads no save still wants. */
export function forgetSystemDownloads(
  wanted: (destination: string) => boolean = () => false,
): void {
  if (!SystemDownloads) return;
  const dropped: number[] = [];
  for (const [destination, download] of leftovers) {
    if (wanted(destination)) continue;
    leftovers.delete(destination);
    dropped.push(download.id);
  }
  if (dropped.length > 0) {
    SystemDownloads.removeAsync(dropped).catch(() => {});
  }
}

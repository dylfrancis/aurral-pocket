import {
  requireOptionalNativeModule,
  type EventSubscription,
} from "expo-modules-core";

export type SystemDownloadStatus =
  "pending" | "running" | "paused" | "successful" | "failed";

export type SystemDownload = {
  id: number;
  /** The file URI it moves to once whole. */
  destination: string;
  /** Opaque: whatever `enqueueAsync` was given. */
  key: string;
  status: SystemDownloadStatus;
  /** A failed download's HTTP status, or DownloadManager's ERROR_ or PAUSED_ code. */
  reason: number;
  /** How much of the file has come. */
  bytes: number;
};

/**
 * Only downloads this module started are listed, checked or removed: the
 * app's WebViews use the same system downloader for files saved from a page.
 */
export type SystemDownloadsModule = {
  /** False when the user has turned the system's download provider off. */
  isAvailable(): boolean;
  /**
   * False from Android 17 on for a server on the same network as the phone, a
   * VPN's included: the system's provider is kept off it, but not Pocket. True
   * when there's no telling.
   */
  canReachAsync(url: string): Promise<boolean>;
  /** Resolves with the download's id. Over cellular only when `allowMetered`. */
  enqueueAsync(
    url: string,
    headers: Record<string, string>,
    destination: string,
    title: string | null,
    allowMetered: boolean,
    key: string,
  ): Promise<number>;
  /** Every download this module started that the system still has. */
  listAsync(): Promise<SystemDownload[]>;
  statusAsync(id: number): Promise<SystemDownload | null>;
  /** Moves a whole file to its destination and forgets it. Resolves with its size. */
  finishAsync(id: number): Promise<number>;
  /** Stops and forgets downloads, deleting their files. */
  removeAsync(ids: number[]): Promise<void>;
  /**
   * Deletes the parts of downloads removed while their SD card was out, which
   * the system couldn't reach to delete.
   */
  sweepIncomingAsync(): Promise<void>;
  /** A download finished or failed, or got nowhere and will be tried again. */
  addListener(
    event: "onComplete" | "onRetrying",
    listener: (event: { id: number }) => void,
  ): EventSubscription;
};

/** Android only. Null on iOS, the web and Expo Go. */
const SystemDownloads =
  requireOptionalNativeModule<SystemDownloadsModule>("SystemDownloads");

export default SystemDownloads;

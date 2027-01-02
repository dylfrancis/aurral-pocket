/**
 * An in-memory stand-in for expo-file-system's File, Directory, Paths and
 * download tasks. Downloads wait until a test finishes or fails them.
 *
 * jest-setup.ts mocks the module with this, so every test starts from an
 * empty disk after `resetFileSystem()`.
 */

type Download = {
  url: string;
  destination: string;
  headers: Record<string, string>;
  /** iOS's default is a background session. */
  sessionType: "background" | "foreground";
  /** Android's DownloadManager only: whether it may use cellular data. */
  allowMetered?: boolean;
  /** What a resumed download was picked up from. */
  resumeData?: string;
  /** A task's file can start with `head`, for a reader of its first bytes. */
  finish: (bytes: number, head?: Uint8Array) => void;
  fail: (message: string) => void;
  /** A task's only: bytes arrive, written to the destination as on Android. */
  receive?: (bytes: number) => void;
  /** A task's only: the server sends the file from its start, as a 200 does. */
  restart?: (bytes: number) => void;
  /** A task's only: fails after `bytes` came, leaving iOS's resume data. */
  failResumable?: (message: string, resumeData: string, bytes: number) => void;
  cancelled: boolean;
  paused?: boolean;
};

type DownloadTaskOptions = {
  headers?: Record<string, string>;
  sessionType?: "background" | "foreground";
  onProgress?: (progress: { bytesWritten: number; totalBytes: number }) => void;
};

type DownloadPauseState = {
  url: string;
  fileUri: string;
  isDirectory: boolean;
  headers?: Record<string, string>;
  resumeData?: string;
};

const files = new Map<string, number>();
/** What a file written as text holds. Downloaded files keep only a size. */
const texts = new Map<string, string>();
/** What a downloaded file starts with, when a test says. */
const heads = new Map<string, Uint8Array>();
/** The app's own folders, there from the start as on a phone. */
const ROOTS = ["file:///documents", "file:///caches"];
const directories = new Set<string>(ROOTS);
export const downloads: Download[] = [];

function join(parts: unknown[]): string {
  return parts
    .map((part) =>
      typeof part === "string" ? part : (part as { uri: string }).uri,
    )
    .reduce((path, part) => `${path.replace(/\/$/, "")}/${part}`);
}

function parentOf(uri: string): string {
  return uri.slice(0, uri.lastIndexOf("/"));
}

export enum FileMode {
  ReadOnly = "r",
}

export class File {
  uri: string;
  constructor(...parts: unknown[]) {
    this.uri = join(parts);
  }
  get name(): string {
    return this.uri.slice(this.uri.lastIndexOf("/") + 1);
  }
  get exists(): boolean {
    return files.has(this.uri);
  }
  get size(): number {
    return files.get(this.uri) ?? 0;
  }
  create(): void {
    files.set(this.uri, 0);
  }
  /** Only the size is kept, so the bytes are zeros. */
  async arrayBuffer(): Promise<ArrayBuffer> {
    return new ArrayBuffer(this.size);
  }
  /** Like the native one, writing creates the file but not its folder. */
  async write(content: string): Promise<void> {
    if (!directories.has(parentOf(this.uri))) {
      throw new Error("No such directory");
    }
    files.set(this.uri, content.length);
    texts.set(this.uri, content);
  }
  async text(): Promise<string> {
    if (!files.has(this.uri)) throw new Error("No such file");
    return texts.get(this.uri) ?? "";
  }
  async move(
    destination: File,
    { overwrite = false }: { overwrite?: boolean } = {},
  ): Promise<void> {
    if (!files.has(this.uri)) throw new Error("No such file");
    if (files.has(destination.uri) && !overwrite) {
      throw new Error("Destination already exists");
    }
    files.set(destination.uri, files.get(this.uri)!);
    const text = texts.get(this.uri);
    if (text === undefined) texts.delete(destination.uri);
    else texts.set(destination.uri, text);
    const head = heads.get(this.uri);
    if (head) heads.set(destination.uri, head);
    else heads.delete(destination.uri);
    files.delete(this.uri);
    texts.delete(this.uri);
    heads.delete(this.uri);
    this.uri = destination.uri;
  }
  open() {
    let offset = 0;
    return {
      close() {},
      /** Zeros past the head a test gave, as only the size is kept. */
      readBytes: async (length: number) => {
        const from = offset;
        offset = Math.min(from + length, this.size);
        const bytes = new Uint8Array(offset - from);
        bytes.set(heads.get(this.uri)?.subarray(from, offset) ?? []);
        return bytes;
      },
      writeBytes: async (bytes: Uint8Array) => {
        files.set(this.uri, this.size + bytes.byteLength);
      },
    };
  }
  delete(): void {
    if (!files.delete(this.uri)) throw new Error("No such file");
    texts.delete(this.uri);
    heads.delete(this.uri);
  }

  static createDownloadTask(
    url: string,
    destination: File,
    options: DownloadTaskOptions = {},
  ): DownloadTask {
    return new DownloadTask(url, destination, options);
  }
}

/**
 * Like the native task: paused, it resolves with null and gives resume data,
 * the length of the file so far as on Android. Picked up with Android's resume
 * data, it cuts the file to that length first.
 */
export class DownloadTask {
  state: "idle" | "active" | "paused" | "completed" | "cancelled" | "error" =
    "idle";
  private resumeData: string | undefined;
  private failedResumeData: string | null = null;
  private download: Download | null = null;
  private settle: {
    resolve: (file: File | null) => void;
    reject: (error: Error) => void;
  } | null = null;

  constructor(
    private url: string,
    private destination: File,
    private options: DownloadTaskOptions = {},
  ) {}

  downloadAsync(): Promise<File | null> {
    if (this.state !== "idle") throw new Error("not idle");
    return this.run(undefined);
  }

  resumeAsync(): Promise<File | null> {
    if (this.state !== "paused") throw new Error("not paused");
    return this.run(this.resumeData);
  }

  private run(resumeData: string | undefined): Promise<File | null> {
    this.state = "active";
    this.failedResumeData = null;
    const uri = this.destination.uri;
    if (resumeData !== undefined && /^\d+$/.test(resumeData)) {
      files.set(uri, Math.min(files.get(uri) ?? 0, Number(resumeData)));
    }
    const task = this;
    const download: Download = {
      url: this.url,
      destination: uri,
      headers: this.options.headers ?? {},
      sessionType: this.options.sessionType ?? "background",
      ...(resumeData !== undefined ? { resumeData } : {}),
      cancelled: false,
      paused: false,
      finish(bytes, head) {
        files.set(uri, bytes);
        if (head) heads.set(uri, head);
        task.state = "completed";
        task.settle?.resolve(new File(uri));
      },
      fail(message) {
        task.state = "error";
        task.settle?.reject(new Error(message));
      },
      receive(bytes) {
        const total = (files.get(uri) ?? 0) + bytes;
        files.set(uri, total);
        task.options.onProgress?.({ bytesWritten: total, totalBytes: -1 });
      },
      restart(bytes) {
        files.set(uri, bytes);
        task.options.onProgress?.({ bytesWritten: bytes, totalBytes: -1 });
      },
      failResumable(message, data, bytes) {
        task.options.onProgress?.({ bytesWritten: bytes, totalBytes: -1 });
        task.failedResumeData = data;
        task.state = "error";
        task.settle?.reject(new Error(message));
      },
    };
    this.download = download;
    downloads.push(download);
    return new Promise<File | null>((resolve, reject) => {
      this.settle = { resolve, reject };
    });
  }

  pause(): void {
    if (this.state !== "active" || !this.download)
      throw new Error("not active");
    this.state = "paused";
    this.download.paused = true;
    this.resumeData = String(files.get(this.destination.uri) ?? 0);
    this.settle?.resolve(null);
  }

  async pauseAsync(): Promise<void> {
    this.pause();
  }

  savable(): DownloadPauseState {
    if (this.state !== "paused") throw new Error("not paused");
    return {
      url: this.url,
      fileUri: this.destination.uri,
      isDirectory: false,
      headers: this.options.headers,
      resumeData: this.resumeData,
    };
  }

  failureResumeData(): string | null {
    return this.failedResumeData;
  }

  cancel(): void {
    if (["completed", "cancelled", "error"].includes(this.state)) return;
    this.state = "cancelled";
    if (this.download) this.download.cancelled = true;
    this.settle?.reject(new Error("cancelled"));
  }

  release(): void {}

  static fromSavable(
    state: DownloadPauseState,
    options: DownloadTaskOptions = {},
  ): DownloadTask {
    const task = new DownloadTask(state.url, new File(state.fileUri), {
      ...options,
      headers: { ...state.headers, ...options.headers },
    });
    task.resumeData = state.resumeData;
    task.state = "paused";
    return task;
  }
}

export class Directory {
  uri: string;
  constructor(...parts: unknown[]) {
    this.uri = join(parts);
  }
  get exists(): boolean {
    return directories.has(this.uri);
  }
  create(): void {
    directories.add(this.uri);
  }
  delete(): void {
    for (const uri of [...directories]) {
      if (uri === this.uri || uri.startsWith(`${this.uri}/`)) {
        directories.delete(uri);
      }
    }
    for (const uri of [...files.keys()]) {
      if (uri.startsWith(`${this.uri}/`)) {
        files.delete(uri);
        texts.delete(uri);
      }
    }
  }
  /** Folders first, then files, as children of this folder. */
  list(): (Directory | File)[] {
    return [
      ...[...directories]
        .filter((uri) => parentOf(uri) === this.uri)
        .map((uri) => new Directory(uri)),
      ...[...files.keys()]
        .filter((uri) => parentOf(uri) === this.uri)
        .map((uri) => new File(uri)),
    ];
  }
  get name(): string {
    return this.uri.slice(this.uri.lastIndexOf("/") + 1);
  }
}

export const Paths = {
  get document(): Directory {
    return new Directory("file:///documents");
  },
  get cache(): Directory {
    return new Directory("file:///caches");
  },
};

/** Put a file on the fake disk, as a download from an earlier run would. */
export function writeFakeFile(uri: string, bytes: number): void {
  directories.add(parentOf(uri));
  files.set(uri, bytes);
}

export function fakeFileExists(uri: string): boolean {
  return files.has(uri);
}

export function fakeFolderExists(uri: string): boolean {
  return directories.has(uri);
}

/** Put a text file on the fake disk, as an earlier run would have written it. */
export function writeFakeText(uri: string, text: string): void {
  directories.add(parentOf(uri));
  files.set(uri, text.length);
  texts.set(uri, text);
}

export function fakeFileText(uri: string): string | null {
  return files.has(uri) ? (texts.get(uri) ?? "") : null;
}

export function resetFileSystem(): void {
  files.clear();
  texts.clear();
  heads.clear();
  directories.clear();
  ROOTS.forEach((root) => directories.add(root));
  downloads.length = 0;
}

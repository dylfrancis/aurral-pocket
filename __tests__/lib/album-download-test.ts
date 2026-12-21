import {
  albumDownload,
  albumDownloadLabel,
  type SongPlaces,
} from "@/lib/album-download";
import type { ActivityItem, ActivityPage } from "@/lib/types/activity";
import type { DownloadStatusEntry } from "@/lib/types/library";

const ALBUM_ID = "14";

const STATUS_BY_LABEL: Record<string, string> = {
  Downloaded: "completed",
  Queued: "pending",
};

function song(
  id: string,
  statusLabel: string,
  overrides: Partial<ActivityItem> = {},
): ActivityItem {
  return {
    id,
    type: "activity",
    source: "slskd",
    kind: "track_download",
    title: `${statusLabel} ${id}`,
    subtitle: null,
    status: STATUS_BY_LABEL[statusLabel] ?? "processing",
    statusLabel,
    requestedAt: "2026-12-19T12:00:00.000Z",
    href: null,
    playlistId: "library",
    jobId: id,
    trackName: id,
    artistName: "Radiohead",
    albumName: "In Rainbows",
    libraryAlbumId: ALBUM_ID,
    requestedBy: null,
    sourceFilename: null,
    upgrade: null,
    inQueue: true,
    ...overrides,
  };
}

const albumRow = (children: ActivityItem[]) =>
  song("grab", "Downloading", { kind: "album_download", children });

const queueOf = (items: ActivityItem[]): ActivityPage => ({
  view: "queue",
  items,
  causes: [],
  cause: null,
  total: items.length,
  matching: items.length,
  filters: [],
  cancelable: 0,
  paused: false,
});

const PLACES: SongPlaces = new Map([
  ["nude", { disc: 1, number: 3 }],
  ["videotape", { disc: 1, number: 10 }],
  ["mk 1", { disc: 2, number: 1 }],
]);

function statusWith(
  status: DownloadStatusEntry["status"],
  counts: Partial<NonNullable<DownloadStatusEntry["counts"]>> = {},
): DownloadStatusEntry {
  return {
    status,
    counts: {
      total: 10,
      available: 6,
      pending: 0,
      downloading: 0,
      done: 0,
      cancel_requested: 0,
      ...counts,
    },
  };
}

const readDownload = (status: DownloadStatusEntry, queue?: ActivityItem[]) =>
  albumDownload(status, queue && queueOf(queue), ALBUM_ID, PLACES);

function labelOf(status: DownloadStatusEntry, queue?: ActivityItem[]) {
  const download = readDownload(status, queue);
  return download && albumDownloadLabel(download);
}

describe("albumDownload", () => {
  it.each(["complete", "partial", "missing", "cancelled", "blocked"] as const)(
    "has nothing on its way for a %s album",
    (status) => {
      expect(
        labelOf(statusWith(status), [albumRow([song("a", "Queued")])]),
      ).toBeNull();
    },
  );

  it("names each stage of a whole album's download", () => {
    const at = (label: string) =>
      labelOf(statusWith("downloading", { downloading: 2 }), [
        albumRow([song("a", label), song("b", label)]),
      ]);
    expect(at("Queued")).toBe("Queued");
    expect(at("Searching")).toBe("Searching for 2 songs");
    expect(at("Downloading")).toBe("Downloading 2 songs");
    expect(at("Processing")).toBe("Processing…");
  });

  // Where no source has the album whole, Aurral lists the song it's on apart
  // from the album's row, and drops it from the queue once it's in.
  it("counts down songs fetched one at a time", () => {
    const waiting = albumRow([song("Videotape", "Queued")]);
    expect(
      labelOf(statusWith("downloading", { downloading: 1, pending: 1 }), [
        song("Nude", "Searching"),
        waiting,
      ]),
    ).toBe("Searching for 2 songs");
    expect(
      labelOf(statusWith("downloading", { done: 1, pending: 1 }), [waiting]),
    ).toBe("Queued");
    expect(
      labelOf(statusWith("downloading", { done: 1, downloading: 1 }), [
        song("Videotape", "Downloading"),
      ]),
    ).toBe("Downloading 1 song");
  });

  it("says songs that have all downloaded are being added", () => {
    // The queue can still be from before the last one finished.
    expect(
      labelOf(statusWith("downloading", { done: 4 }), [
        albumRow([song("a", "Downloading")]),
      ]),
    ).toBe("Adding to Library…");
  });

  it("goes by the album's own status when Activity doesn't list it", () => {
    expect(labelOf({ status: "downloading" })).toBe("Downloading…");
    expect(labelOf(statusWith("downloading", { downloading: 3 }))).toBe(
      "Downloading 3 songs",
    );
    expect(labelOf(statusWith("queued", { pending: 3 }), [])).toBe("Queued");
    expect(
      labelOf(statusWith("downloading", { downloading: 1 }), [
        song("a", "Searching", { libraryAlbumId: "15" }),
      ]),
    ).toBe("Downloading 1 song");
  });

  it("lists songs by their places on the page, as Aurral numbers few", () => {
    const download = readDownload(
      statusWith("downloading", { downloading: 4 }),
      [
        song("Unlisted", "Queued"),
        song("MK 1", "Queued"),
        albumRow([song("Videotape", "Queued", { trackNumber: 10 })]),
        song("Nude", "Searching"),
      ],
    );
    expect(
      download?.songs.map(({ trackName, trackNumber }) => [
        trackName,
        trackNumber,
      ]),
    ).toEqual([
      ["Nude", 3],
      ["Videotape", 10],
      ["Unlisted", null],
      ["MK 1", 1],
    ]);
  });

  it("leaves out a song a flow fetches for itself", () => {
    const download = readDownload(
      statusWith("downloading", { downloading: 1 }),
      [
        song("flow", "Searching", { playlistId: "flow-1" }),
        song("own", "Downloading"),
      ],
    );
    expect(download?.songs.map(({ id }) => id)).toEqual(["own"]);
  });
});

jest.mock("@/lib/api/activity", () => ({
  getActivityPage: jest.fn(),
}));

jest.mock("@/lib/api/flow", () => ({
  approveBlockedJob: jest.fn(),
  denyBlockedJob: jest.fn(),
}));

jest.mock("expo-router", () => ({
  useFocusEffect: jest.fn(),
}));

jest.mock("expo-router/react-navigation", () => ({
  useIsFocused: () => true,
}));

jest.mock("@/contexts/auth-context", () => ({
  useAuth: () => ({ user: { id: 1, role: "admin" } }),
}));

jest.mock("@/lib/api/live-socket", () => require("@/test-support/live-socket"));

import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useActivityPages } from "@/hooks/activity/use-activity";
import {
  useApproveBlockedJob,
  useDenyBlockedJob,
} from "@/hooks/activity/use-review-job";
import type { ActivityView } from "@/lib/activity-views";
import { getActivityPage } from "@/lib/api/activity";
import { approveBlockedJob, denyBlockedJob } from "@/lib/api/flow";
import type { ActivityItem } from "@/lib/types/activity";
import { mockLive } from "@/test-support/live-socket";

const mockGetActivityPage = getActivityPage as jest.Mock;
const mockApprove = approveBlockedJob as jest.Mock;
const mockDeny = denyBlockedJob as jest.Mock;

function track(jobId: string, status = "blocked"): ActivityItem {
  return {
    id: `track-${jobId}`,
    type: "activity",
    source: "slskd",
    kind: "track_download",
    title: jobId,
    subtitle: null,
    status,
    statusLabel: status === "blocked" ? "Review" : "Downloaded",
    requestedAt: "2026-12-07T00:00:00.000Z",
    href: null,
    playlistId: "library",
    jobId,
    trackName: jobId,
    artistName: null,
    albumName: null,
    libraryAlbumId: null,
    requestedBy: null,
    sourceFilename: null,
    upgrade: null,
    inQueue: status === "blocked",
  };
}

function album(...children: ActivityItem[]): ActivityItem {
  return {
    ...track("album"),
    id: "album",
    kind: "album_download",
    jobId: null,
    statusLabel: "Needs review",
    children,
  };
}

function serve(...items: ActivityItem[]) {
  mockGetActivityPage.mockResolvedValue({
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
}

function statusLabels(items: ActivityItem[]) {
  return items.map((item) => [
    item.id,
    item.statusLabel,
    ...(item.children ?? []).map((child) => child.statusLabel),
  ]);
}

function deferred() {
  let resolve = () => {};
  let reject = (_error: Error) => {};
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

let client: QueryClient;

beforeEach(() => {
  mockLive.reset();
  jest.clearAllMocks();
  client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false, gcTime: 0 },
    },
  });
});

afterEach(() => client.clear());

async function renderView(view: ActivityView) {
  const { result } = await renderHook(
    () => ({
      activity: useActivityPages(view, { status: null, cause: null }),
      approve: useApproveBlockedJob(),
      deny: useDenyBlockedJob(),
    }),
    {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  await waitFor(() => expect(result.current.activity.page).toBeDefined());
  return result;
}

it("keeps an album in Review until its last track is decided", async () => {
  serve(album(track("a"), track("b"), track("c", "completed")));
  mockApprove.mockReturnValue(new Promise(() => {}));
  mockDeny.mockReturnValue(new Promise(() => {}));
  const result = await renderView("review");

  await act(async () => result.current.approve.mutate("a"));
  expect(statusLabels(result.current.activity.items)).toEqual([
    ["album", "Needs review", "Approving", "Review", "Downloaded"],
  ]);

  await act(async () => result.current.deny.mutate("b"));
  expect(result.current.activity.items).toEqual([]);
});

it("keeps an album in the Queue once its tracks are decided, but not a track's own row", async () => {
  serve(album(track("a")), track("b"));
  mockApprove.mockReturnValue(new Promise(() => {}));
  mockDeny.mockReturnValue(new Promise(() => {}));
  const result = await renderView("queue");

  await act(async () => {
    result.current.approve.mutate("a");
    result.current.deny.mutate("b");
  });

  expect(statusLabels(result.current.activity.items)).toEqual([
    ["album", "Approving", "Approving"],
  ]);
});

it("holds a decision through a read that still has its track awaiting review", async () => {
  serve(album(track("a"), track("b")));
  const approveB = deferred();
  mockApprove.mockImplementation((jobId: string) =>
    jobId === "a" ? Promise.resolve() : approveB.promise,
  );
  const result = await renderView("review");
  serve(album(track("a", "completed"), track("b"), track("c")));

  // Aurral answers the first approval while the second still imports.
  await act(async () => {
    result.current.approve.mutate("b");
    result.current.approve.mutate("a");
  });

  await waitFor(() =>
    expect(statusLabels(result.current.activity.items)).toEqual([
      ["album", "Needs review", "Downloaded", "Approving", "Review"],
    ]),
  );
});

it("gives a track back when Aurral refuses the decision", async () => {
  serve(track("a"));
  const approval = deferred();
  mockApprove.mockReturnValue(approval.promise);
  const result = await renderView("review");
  await act(async () => result.current.approve.mutate("a"));
  expect(result.current.activity.items).toEqual([]);

  await act(async () => approval.reject(new Error("refused")));

  await waitFor(() =>
    expect(statusLabels(result.current.activity.items)).toEqual([
      ["track-a", "Review"],
    ]),
  );
});

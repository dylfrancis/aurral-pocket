jest.mock("@/lib/api/client", () => ({
  ApiError: jest.requireActual("@/lib/api/client").ApiError,
  api: {
    defaults: { baseURL: "https://example.com/api" },
    get: jest.fn(),
    put: jest.fn(),
    post: jest.fn(),
    delete: jest.fn(),
  },
}));

jest.mock("@/lib/api/live-socket", () => require("@/test-support/live-socket"));

jest.mock("burnt", () => ({ toast: jest.fn() }));

import React from "react";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import * as Burnt from "burnt";
import { api, ApiError } from "@/lib/api/client";
import { flowKeys, libraryKeys, searchKeys } from "@/lib/query-keys";
import {
  useConvertFlowToStaticPlaylist,
  useCreateFlow,
  useCreateFlowFromTemplate,
  useCreateSharedPlaylist,
  useDeleteSharedPlaylist,
  useDownloadSavedFlowTracks,
  useSetFlowEnabled,
  useStartFlow,
  useUpdateFlow,
} from "@/hooks/flow/use-flow-mutations";
import { playlistJobsQueryOptions } from "@/hooks/flow/use-flow-status";
import { useLibraryUpdates } from "@/hooks/library/use-library-updates";
import { newFlowFormValues } from "@/lib/flow-format";
import type {
  FlowFormValues,
  FlowJob,
  FlowStatusSnapshot,
} from "@/lib/types/flow";
import { mockLive } from "@/test-support/live-socket";

const mockGet = api.get as jest.Mock;
const mockPut = api.put as jest.Mock;
const mockPost = api.post as jest.Mock;

function makeWrapper() {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false, gcTime: 0 } },
  });
  function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  }
  return Wrapper;
}

const OK = { success: true };

beforeEach(() => {
  jest.clearAllMocks();
  mockPut.mockResolvedValue(OK);
  mockPost.mockResolvedValue(OK);
});

describe("flow error toasts", () => {
  const NOT_FOUND = "Flow not found";

  it.each([
    {
      name: "Start",
      request: mockPost,
      useAction: () => {
        const { mutateAsync } = useStartFlow();
        return () => mutateAsync({ flowId: "flow-1" });
      },
      title: "Couldn't start flow",
    },
    {
      name: "the enable toggle",
      request: mockPut,
      useAction: () => {
        const { mutateAsync } = useSetFlowEnabled();
        return () => mutateAsync({ flowId: "flow-1", enabled: true });
      },
      title: "Couldn't turn on flow",
    },
  ])(
    "shows the server's message when $name fails",
    async ({ request, useAction, title }) => {
      request.mockRejectedValue(new ApiError(404, NOT_FOUND));
      const { result } = await renderHook(() => useAction(), {
        wrapper: makeWrapper(),
      });

      await act(() => result.current().catch(() => {}));

      expect(Burnt.toast).toHaveBeenCalledWith({
        title,
        message: NOT_FOUND,
        preset: "error",
      });
    },
  );
});

describe("useConvertFlowToStaticPlaylist", () => {
  const convert = async () => {
    const { result } = await renderHook(
      () => useConvertFlowToStaticPlaylist(),
      { wrapper: makeWrapper() },
    );
    await act(() =>
      result.current
        .mutateAsync({ flowId: "flow-1", name: "Chill Static" })
        .catch(() => {}),
    );
  };

  it("says where the playlist went", async () => {
    mockPost.mockResolvedValue({
      success: true,
      playlist: { id: "pl-1", name: "Chill Static" },
    });

    await convert();

    expect(Burnt.toast).toHaveBeenCalledWith({
      title: "Saved to Playlists in Library",
      message: "Chill Static",
      preset: "done",
    });
  });

  it("reports why a conversion failed", async () => {
    const reason = "Download at least one flow track before saving a playlist.";
    mockPost.mockRejectedValue(new ApiError(400, reason));

    await convert();

    expect(Burnt.toast).toHaveBeenCalledWith({
      title: "Couldn't save playlist",
      message: reason,
      preset: "error",
    });
  });
});

describe("useCreateSharedPlaylist until listed", () => {
  const listing = (ids: string[]) => ({
    flows: [],
    staticPlaylists: ids.map((id) => ({ id, name: id, trackCount: 0 })),
  });

  beforeEach(() => {
    jest.useFakeTimers();
    mockPost.mockResolvedValue({
      success: true,
      playlistId: "pl-new",
      queued: true,
      operationId: "op-1",
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  async function create() {
    const { result } = await renderHook(() => useCreateSharedPlaylist(), {
      wrapper: makeWrapper(),
    });
    const outcome: { value?: unknown; error?: Error } = {};
    await act(async () => {
      result.current
        .mutateAsync({ name: "Keepers", untilListed: true })
        .then((value) => (outcome.value = value))
        .catch((error: Error) => (outcome.error = error));
    });
    return outcome;
  }

  it("settles once the server lists the new playlist", async () => {
    mockGet
      .mockResolvedValueOnce(listing(["pl-old"]))
      .mockResolvedValue(listing(["pl-old", "pl-new"]));

    const outcome = await create();
    expect(outcome).toEqual({});

    await act(() => jest.advanceTimersByTimeAsync(750));
    expect(outcome.value).toEqual({
      playlistId: "pl-new",
      operationId: "op-1",
    });
    expect(mockPost).toHaveBeenCalledWith("/playlists/static-playlists", {
      name: "Keepers",
    });
  });

  it("fails when the server never lists it, as with a taken name", async () => {
    mockGet.mockResolvedValue(listing(["pl-old"]));

    const outcome = await create();
    await act(() => jest.advanceTimersByTimeAsync(16_000));
    expect(outcome.error?.message).toBe(
      `Aurral hasn't listed "Keepers" yet. Another playlist may already use that name.`,
    );
  });
});

describe("useCreateFlowFromTemplate", () => {
  async function renderWithStatus(flows: { id: string; name: string }[]) {
    // A finite gcTime leaves a timer on the seeded query that keeps Jest alive.
    const client = new QueryClient({
      defaultOptions: {
        queries: { gcTime: Infinity },
        mutations: { retry: false, gcTime: 0 },
      },
    });
    client.setQueryData(flowKeys.status(), {
      flows,
      staticPlaylists: [{ id: "pl-1", name: "Release Radar 2" }],
    } as FlowStatusSnapshot);
    mockGet.mockReturnValue(new Promise(() => {}));
    const { result } = await renderHook(() => useCreateFlowFromTemplate(), {
      wrapper: ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
    return { client, result };
  }

  // Flows and playlists share names, as on the web.
  it("names the flow past any flow or playlist that has the name, and turns it on", async () => {
    const created = { id: "flow-2", name: "Release Radar 3", enabled: false };
    mockPost.mockResolvedValue({ success: true, flow: created });
    const { client, result } = await renderWithStatus([
      { id: "flow-1", name: "release radar" },
    ]);

    await act(() =>
      result.current.mutateAsync({
        id: "release-radar",
        name: "Release Radar",
      }),
    );

    expect(mockPost).toHaveBeenCalledWith("/playlists/flows", {
      templateId: "release-radar",
      name: "Release Radar 3",
    });
    expect(mockPut).toHaveBeenCalledWith("/playlists/flows/flow-2/enabled", {
      enabled: true,
    });
    // Listed before the status refetch answers, so its page can open.
    expect(
      client.getQueryData<FlowStatusSnapshot>(flowKeys.status())?.flows,
    ).toEqual([
      { id: "flow-1", name: "release radar" },
      { ...created, enabled: true },
    ]);
  });

  it("keeps the flow it made when it can't turn it on", async () => {
    const created = { id: "flow-2", name: "Release Radar", enabled: false };
    mockPost.mockResolvedValue({ success: true, flow: created });
    mockPut.mockRejectedValue(new Error("Server unavailable"));
    const { result } = await renderWithStatus([]);

    let made: unknown;
    await act(async () => {
      made = await result.current.mutateAsync({
        id: "release-radar",
        name: "Release Radar",
      });
    });

    expect(made).toEqual(created);
    expect(Burnt.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Made Release Radar, but couldn't turn it on",
        preset: "error",
      }),
    );
  });
});

describe("useCreateFlow", () => {
  // Made already, so it must open rather than be made again under a taken name.
  it("keeps the flow it made when it can't show it in Playlists", async () => {
    const created = { id: "flow-2", name: "Discover", enabled: false };
    mockPost.mockResolvedValue({ success: true, flow: created });
    mockPut.mockImplementation((path: string) =>
      path.endsWith("/enabled")
        ? Promise.resolve(OK)
        : Promise.reject(new Error("Server unavailable")),
    );
    const { result } = await renderHook(() => useCreateFlow(), {
      wrapper: makeWrapper(),
    });

    let made: unknown;
    await act(async () => {
      made = await result.current.mutateAsync({
        values: { ...newFlowFormValues([]), showInLibrary: true },
        enabled: true,
      });
    });

    expect(made).toEqual({ ...created, enabled: true, showInLibrary: false });
    expect(Burnt.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Made Discover, but couldn't show it in Playlists",
        preset: "error",
      }),
    );
  });
});

describe("name conflicts", () => {
  const values: FlowFormValues = { ...newFlowFormValues([]), name: "Chill" };

  async function saveError(useSave: () => () => Promise<unknown>) {
    const { result } = await renderHook(() => useSave(), {
      wrapper: makeWrapper(),
    });
    let error: Error | undefined;
    await act(async () => {
      await result.current().catch((err: Error) => {
        error = err;
      });
    });
    return error;
  }

  const useCreate = () => {
    const { mutateAsync } = useCreateFlow();
    return () => mutateAsync({ values, enabled: false });
  };

  it.each([
    {
      name: "creating a flow",
      request: mockPost,
      serverMessage: 'Flow name "Chill" already exists',
      useSave: useCreate,
    },
    {
      name: "creating a flow from a template",
      request: mockPost,
      serverMessage: 'Flow name "Chill" already exists',
      useSave: () => {
        const { mutateAsync } = useCreateFlowFromTemplate();
        return () => mutateAsync({ id: "discover-weekly", name: "Chill" });
      },
    },
    {
      name: "renaming a flow",
      request: mockPut,
      serverMessage: 'Flow name "Chill" already exists',
      useSave: () => {
        const { mutateAsync } = useUpdateFlow();
        return () => mutateAsync({ flowId: "flow-1", values });
      },
    },
    {
      name: "converting a flow",
      request: mockPost,
      serverMessage: 'Playlist "Chill" already exists',
      useSave: () => {
        const { mutateAsync } = useConvertFlowToStaticPlaylist();
        return () => mutateAsync({ flowId: "flow-1", name: "Chill" });
      },
    },
  ])(
    "names both kinds when $name collides",
    async ({ request, serverMessage, useSave }) => {
      request.mockRejectedValue(new ApiError(400, serverMessage));

      const error = await saveError(useSave);

      expect(error?.message).toBe(
        '"Chill" is already used by a flow or a playlist.',
      );
    },
  );

  it("leaves other failures in the server's words", async () => {
    const reason = "scheduleDays must include at least one day";
    mockPost.mockRejectedValue(new ApiError(400, reason));

    const error = await saveError(useCreate);

    expect(error?.message).toBe(reason);
  });
});

describe("useDownloadSavedFlowTracks", () => {
  it("keeps the rows downloading once the server answers, before its jobs move", async () => {
    const client = new QueryClient({
      defaultOptions: {
        queries: { gcTime: Infinity, retry: false },
        mutations: { retry: false, gcTime: 0 },
      },
    });
    // Until its jobs move, the server still lists the track as saved.
    mockGet.mockResolvedValue([{ id: "job-1", status: "saved" }]);
    const { result } = await renderHook(
      () => {
        useQuery(playlistJobsQueryOptions("flow-1"));
        return useDownloadSavedFlowTracks();
      },
      {
        wrapper: ({ children }: { children: React.ReactNode }) => (
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        ),
      },
    );
    await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(1));

    await act(() => result.current.mutateAsync("flow-1"));
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(
      client.getQueryData<FlowJob[]>(flowKeys.jobs("flow-1"))?.[0].status,
    ).toBe("pending");
  });
});

describe("useDeleteSharedPlaylist", () => {
  const mockDelete = api.delete as jest.Mock;
  const SONGS = libraryKeys.songViews();
  const SEARCH = searchKeys.catalog("weezer");
  let client: QueryClient;

  const deletePlaylist = async (deleteTracks: boolean) => {
    const { result } = await renderHook(
      () => {
        useLibraryUpdates();
        return useDeleteSharedPlaylist();
      },
      {
        wrapper: ({ children }: { children: React.ReactNode }) => (
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        ),
      },
    );
    await act(() =>
      result.current.mutateAsync({ playlistId: "pl-1", deleteTracks }),
    );
  };
  const isStale = (key: readonly unknown[]) =>
    client.getQueryState(key)?.isInvalidated;

  beforeEach(() => {
    jest.useFakeTimers();
    mockDelete.mockResolvedValue({ success: true, queued: true });
    client = new QueryClient();
    client.setQueryData(SONGS, []);
    client.setQueryData(SEARCH, []);
  });

  afterEach(() => {
    client.clear();
    jest.useRealTimers();
  });

  it("keeps the songs, and leaves the Library's reads alone", async () => {
    await deletePlaylist(false);
    await act(() => jest.advanceTimersByTimeAsync(5_000));

    expect(mockDelete).toHaveBeenCalledWith(
      "/playlists/static-playlists/pl-1",
      { params: undefined },
    );
    expect(isStale(SONGS)).toBe(false);
  });

  // The server answers before it deletes them, so a reread then finds them.
  it("rereads the Library and search once the scan after the songs' deletion reports", async () => {
    await deletePlaylist(true);

    expect(mockDelete).toHaveBeenCalledWith(
      "/playlists/static-playlists/pl-1",
      { params: { deleteTracks: true } },
    );
    expect(isStale(SONGS)).toBe(false);

    await act(async () =>
      mockLive.push({ channel: "library", type: "library_scan_completed" }),
    );

    expect(isStale(SONGS)).toBe(true);
    expect(isStale(SEARCH)).toBe(true);
  });

  it("rereads them after a wait when no scan is heard of", async () => {
    await deletePlaylist(true);
    await act(() => jest.advanceTimersByTimeAsync(5_000));

    expect(isStale(SONGS)).toBe(true);
    expect(isStale(SEARCH)).toBe(true);
  });
});

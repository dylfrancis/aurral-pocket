jest.mock("@/lib/api/plugins", () => ({
  getPluginActions: jest.fn(),
  getAlbumGroups: jest.fn(),
  runPluginAction: jest.fn(),
}));

import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  resetAlbumGroupsViewForTests,
  useAlbumGroups,
} from "@/hooks/plugins/use-album-groups";
import { getAlbumGroups, getPluginActions } from "@/lib/api/plugins";
import type { AlbumGroups } from "@/lib/types/plugins";

const mockGetPluginActions = getPluginActions as jest.Mock;
const mockGetAlbumGroups = getAlbumGroups as jest.Mock;

const BY_WORK: AlbumGroups = {
  tab: "By work",
  groups: [
    {
      title: "Symphony No. 4 in E minor, Op. 98",
      tracks: [{ trackId: 101 }, { trackId: 102 }],
    },
  ],
};

let client: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function renderGroups(
  albumId: string | undefined,
  trackIds: string[] = ["101", "102", "103"],
  previewing = false,
) {
  return renderHook(() => useAlbumGroups(albumId, trackIds, { previewing }), {
    wrapper,
  });
}

beforeEach(async () => {
  jest.clearAllMocks();
  resetAlbumGroupsViewForTests();
  await AsyncStorage.clear();
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  mockGetPluginActions.mockResolvedValue({ actions: [], albumGroups: true });
  mockGetAlbumGroups.mockResolvedValue(BY_WORK);
});

describe("useAlbumGroups", () => {
  it("shows the plugin's tab first, with its groups", async () => {
    const { result } = await renderGroups("14");

    await waitFor(() => expect(result.current.tabs?.tab).toBe("By work"));
    expect(result.current.tabs?.view).toBe("groups");
    expect(result.current.groups).toBe(BY_WORK.groups);
    expect(mockGetAlbumGroups).toHaveBeenCalledWith("14", expect.anything());
  });

  it("asks for nothing when no plugin groups albums", async () => {
    mockGetPluginActions.mockResolvedValue({ actions: [], albumGroups: false });
    const { result } = await renderGroups("14");

    await waitFor(() => expect(mockGetPluginActions).toHaveBeenCalled());
    expect(mockGetAlbumGroups).not.toHaveBeenCalled();
    expect(result.current).toEqual({ groups: [], tabs: null });
  });

  it("asks for nothing before the page has a Library album", async () => {
    await renderGroups(undefined);

    await waitFor(() => expect(mockGetPluginActions).toHaveBeenCalled());
    expect(mockGetAlbumGroups).not.toHaveBeenCalled();
  });

  it("shows no tab when the plugin groups none of the page's tracks", async () => {
    const { result } = await renderGroups("14", ["900", "901"]);

    await waitFor(() => expect(mockGetAlbumGroups).toHaveBeenCalled());
    await act(async () => {});
    expect(result.current).toEqual({ groups: [], tabs: null });
  });

  it("keeps the plain list when the plugin fails", async () => {
    mockGetAlbumGroups.mockRejectedValue(
      new Error("Plugin album groups failed"),
    );
    const { result } = await renderGroups("14");

    await waitFor(() => expect(mockGetAlbumGroups).toHaveBeenCalledTimes(1));
    await act(async () => {});
    expect(result.current).toEqual({ groups: [], tabs: null });
  });

  it("shows no tab while another edition is previewed", async () => {
    const { result } = await renderGroups("14", ["101"], true);

    await waitFor(() => expect(mockGetAlbumGroups).toHaveBeenCalled());
    await act(async () => {});
    expect(result.current).toEqual({ groups: [], tabs: null });
  });

  it("remembers By track for the next album", async () => {
    const first = await renderGroups("14");
    await waitFor(() => expect(first.result.current.tabs).not.toBeNull());

    await act(async () => first.result.current.tabs?.choose("tracks"));

    expect(first.result.current.tabs?.view).toBe("tracks");
    expect(first.result.current.groups).toEqual([]);
    expect(await AsyncStorage.getItem("album_groups_view")).toBe("tracks");
    await first.unmount();

    const next = await renderGroups("15");
    await waitFor(() => expect(next.result.current.tabs).not.toBeNull());
    expect(next.result.current.tabs?.view).toBe("tracks");
  });

  it("opens on the choice stored before the app started", async () => {
    await AsyncStorage.setItem("album_groups_view", "tracks");
    const { result } = await renderGroups("14");

    await waitFor(() => expect(result.current.tabs?.view).toBe("tracks"));
    expect(result.current.groups).toEqual([]);
  });
});

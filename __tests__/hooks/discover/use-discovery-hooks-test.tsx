jest.mock("@/lib/api/search", () => ({
  getDiscovery: jest.fn(),
  getRecentReleases: jest.fn(),
  getNearbyShows: jest.fn(),
}));

jest.mock("@/lib/api/explore", () => ({
  saveNearbyLocation: jest.fn(() => Promise.resolve({ location: null })),
}));

import React from "react";
import {
  act,
  cleanup,
  renderHook,
  waitFor,
} from "@testing-library/react-native";
import * as Burnt from "burnt";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { saveNearbyLocation } from "@/lib/api/explore";
import {
  getDiscovery,
  getRecentReleases,
  getNearbyShows,
} from "@/lib/api/search";
import {
  useDiscovery,
  useRecentReleases,
  useNearbyShows,
} from "@/hooks/discover";

const mockGetDiscovery = getDiscovery as jest.Mock;
const mockSaveNearbyLocation = saveNearbyLocation as jest.Mock;
const mockGetRecentReleases = getRecentReleases as jest.Mock;
const mockGetNearbyShows = getNearbyShows as jest.Mock;

// The discover hooks set their own multi-hour gcTime, which overrides the
// gcTime: 0 default below. React Query arms a setTimeout(gcTime) per cache entry
// once its last observer unmounts, so without an explicit clear() each test
// leaves a 30-60 minute timer holding the event loop open and Jest never exits.
const clients: QueryClient[] = [];

function makeWrapper() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { gcTime: 0 },
    },
  });
  clients.push(client);
  function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
  }
  return { wrapper: Wrapper, client };
}

beforeEach(() => {
  jest.clearAllMocks();
});

afterEach(() => {
  // Unmount before clearing: Jest runs same-level afterEach hooks in reverse
  // registration order, so the library's own cleanup would otherwise run after
  // this one and re-arm the gc timers that clear() just dropped.
  cleanup();
  clients.forEach((client) => client.clear());
  clients.length = 0;
});

describe("useDiscovery", () => {
  it("calls getDiscovery and returns the response", async () => {
    const data = {
      recommendations: [],
      globalTop: [],
      basedOn: [],
      topTags: [],
      topGenres: [],
      lastUpdated: null,
      configured: true,
    };
    mockGetDiscovery.mockResolvedValue(data);

    const { wrapper } = makeWrapper();
    const { result } = await renderHook(() => useDiscovery(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(data);
    expect(mockGetDiscovery).toHaveBeenCalledTimes(1);
  });
});

describe("useRecentReleases", () => {
  it("calls getRecentReleases", async () => {
    mockGetRecentReleases.mockResolvedValue([]);

    const { wrapper } = makeWrapper();
    const { result } = await renderHook(() => useRecentReleases(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockGetRecentReleases).toHaveBeenCalled();
  });
});

describe("useNearbyShows", () => {
  const response = (location: object | null = null) => ({
    configured: true,
    location,
    shows: [],
  });

  async function renderNearby() {
    const { wrapper } = makeWrapper();
    const hook = await renderHook(() => useNearbyShows(), { wrapper });
    // A failed load is tried once more, a second later.
    await waitFor(() => expect(hook.result.current.isLoading).toBe(false), {
      timeout: 3000,
    });
    return hook;
  }

  it("saves Your Location with Aurral, then reads the shows again", async () => {
    mockGetNearbyShows.mockResolvedValue(response());
    const { result } = await renderNearby();
    expect(mockGetNearbyShows).toHaveBeenCalledTimes(1);

    await act(() => result.current.chooseYourLocation());

    expect(mockSaveNearbyLocation).toHaveBeenCalledWith({ mode: "ip" });
    await waitFor(() => expect(mockGetNearbyShows).toHaveBeenCalledTimes(2));
  });

  it.each([
    ["75001", "FR", { mode: "zip", zip: "75001", country: "FR" }],
    ["45202", "", { mode: "zip", zip: "45202" }],
  ])("saves the ZIP %s with Aurral", async (zip, country, choice) => {
    mockGetNearbyShows.mockResolvedValue(response());
    const { result } = await renderNearby();

    await act(() => result.current.saveZip(zip, country));

    expect(mockSaveNearbyLocation).toHaveBeenCalledWith(choice);
  });

  it("says why when the shows don't load, after one more try", async () => {
    mockGetNearbyShows.mockRejectedValue(new Error("No connection"));
    const { result } = await renderNearby();

    expect(mockGetNearbyShows).toHaveBeenCalledTimes(2);
    expect(result.current.errorMessage).toBe("No connection");
  });

  it("keeps the shows when a refresh fails", async () => {
    mockGetNearbyShows.mockResolvedValue(
      response({ source: "ip", resolved: true }),
    );
    const { result } = await renderNearby();
    mockGetNearbyShows.mockRejectedValue(new Error("No connection"));

    const refreshed = await act(() => result.current.refetch());

    expect(refreshed.isError).toBe(true);
    expect(result.current.data?.shows).toEqual([]);
    expect(result.current.errorMessage).toBeNull();
  });

  it("drops the last location's shows when the new one's don't load", async () => {
    mockGetNearbyShows.mockResolvedValue(
      response({ source: "ip", resolved: true }),
    );
    const { result } = await renderNearby();
    mockGetNearbyShows.mockRejectedValue(new Error("No connection"));

    await act(() => result.current.saveZip("75001", "FR"));

    await waitFor(
      () => expect(result.current.errorMessage).toBe("No connection"),
      { timeout: 3000 },
    );
    expect(result.current.data).toBeUndefined();
  });

  it("says when a location isn't saved, and keeps the last one's shows", async () => {
    mockGetNearbyShows.mockResolvedValue(
      response({ source: "ip", resolved: true }),
    );
    const { result } = await renderNearby();
    mockSaveNearbyLocation.mockRejectedValueOnce(new Error("No connection"));

    await act(() => result.current.saveZip("75001", "FR"));

    await waitFor(() =>
      expect(Burnt.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Couldn't save your location",
          message: "No connection",
        }),
      ),
    );
    expect(result.current.mode).toBe("ip");
    expect(mockGetNearbyShows).toHaveBeenCalledTimes(1);
  });

  describe("a location the phone kept before Aurral saved one", () => {
    beforeEach(() =>
      AsyncStorage.multiSet([
        ["discoverNearbyMode", "zip"],
        ["discoverNearbyZip", "75001"],
        ["discoverNearbyCountry", "FR"],
      ]),
    );

    it("goes to Aurral when it has none, then leaves the phone", async () => {
      mockGetNearbyShows.mockResolvedValue(response());
      await renderNearby();

      await waitFor(() =>
        expect(mockSaveNearbyLocation).toHaveBeenCalledWith({
          mode: "zip",
          zip: "75001",
          country: "FR",
        }),
      );
      await waitFor(async () =>
        expect(await AsyncStorage.getItem("discoverNearbyZip")).toBeNull(),
      );
      expect(mockSaveNearbyLocation).toHaveBeenCalledTimes(1);
    });

    it("only leaves the phone when Aurral has one", async () => {
      mockGetNearbyShows.mockResolvedValue(
        response({ source: "ip", resolved: true }),
      );
      await renderNearby();

      await waitFor(async () =>
        expect(await AsyncStorage.getItem("discoverNearbyMode")).toBeNull(),
      );
      expect(mockSaveNearbyLocation).not.toHaveBeenCalled();
    });

    it("stays on the phone for the next try when Aurral doesn't save it", async () => {
      mockGetNearbyShows.mockResolvedValue(response());
      mockSaveNearbyLocation.mockRejectedValueOnce(new Error("No connection"));
      await renderNearby();

      await waitFor(() => expect(mockSaveNearbyLocation).toHaveBeenCalled());
      await act(async () => {});
      expect(await AsyncStorage.getItem("discoverNearbyMode")).toBe("zip");
      expect(await AsyncStorage.getItem("discoverNearbyZip")).toBe("75001");
      expect(await AsyncStorage.getItem("discoverNearbyCountry")).toBe("FR");
    });
  });

  it("offers the saved ZIP only for a location chosen by ZIP", async () => {
    mockGetNearbyShows.mockResolvedValue(
      response({ source: "ip", resolved: true, postalCode: "45202" }),
    );
    const { result } = await renderNearby();

    expect(result.current.mode).toBe("ip");
    expect(result.current.appliedZip).toBe("");
  });
});

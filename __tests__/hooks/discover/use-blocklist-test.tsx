jest.mock("@/lib/api/discovery-feedback", () => ({
  addDiscoveryFeedback: jest.fn(),
  deleteDiscoveryFeedback: jest.fn(),
  getDiscoveryFeedback: jest.fn(),
}));

import React from "react";
import { act, renderHook } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as Burnt from "burnt";
import { useBlocklistMutations } from "@/hooks/discover/use-blocklist";
import {
  addDiscoveryFeedback,
  deleteDiscoveryFeedback,
} from "@/lib/api/discovery-feedback";

const mockAdd = addDiscoveryFeedback as jest.Mock;
const mockDelete = deleteDiscoveryFeedback as jest.Mock;
const mockToast = Burnt.toast as jest.Mock;

let client: QueryClient;

beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient({
    defaultOptions: { mutations: { retry: false, gcTime: 0 } },
  });
});

afterEach(() => {
  client.clear();
});

async function renderMutations() {
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useBlocklistMutations(), { wrapper });
}

describe("useBlocklistMutations", () => {
  it("says when a block fails", async () => {
    mockAdd.mockRejectedValue(new Error("Server unavailable"));
    const { result } = await renderMutations();

    await act(() =>
      result.current.blockArtist
        .mutateAsync({ name: "Radiohead" })
        .catch(() => {}),
    );

    expect(mockToast).toHaveBeenCalledWith({
      title: "Couldn't block artist",
      preset: "error",
    });
  });

  it("says when an unblock fails", async () => {
    mockDelete.mockRejectedValue(new Error("Server unavailable"));
    const { result } = await renderMutations();

    await act(() =>
      result.current.unblockArtist
        .mutateAsync({ id: "fb-4", artistId: null, name: "Radiohead" })
        .catch(() => {}),
    );

    expect(mockToast).toHaveBeenCalledWith({
      title: "Couldn't unblock artist",
      preset: "error",
    });
  });
});

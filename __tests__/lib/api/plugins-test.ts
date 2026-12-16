import { fetch } from "expo/fetch";
import { setAuthToken, setBaseUrl } from "@/lib/api/client";
import {
  getAlbumGroups,
  getPluginActions,
  runPluginAction,
} from "@/lib/api/plugins";
import type { PluginAction } from "@/lib/types/plugins";

const requests = jest.mocked(fetch);

const SYNC_TO_BOX: PluginAction = {
  pluginId: "send-to-box",
  pluginName: "Send to Box",
  id: "send",
  label: "Send to Box",
  target: "playlist",
};

/** Answers after `ms`, unless the caller gives up first, as fetch does. */
function answerAfter(ms: number, message: string) {
  return (_url: unknown, init?: { signal?: AbortSignal | null }) =>
    new Promise<Awaited<ReturnType<typeof fetch>>>((resolve, reject) => {
      const timer = setTimeout(
        () =>
          resolve({
            ok: true,
            status: 200,
            text: async () => JSON.stringify({ message }),
          } as Awaited<ReturnType<typeof fetch>>),
        ms,
      );
      init?.signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(new Error("aborted"));
      });
    });
}

function answer(body: unknown) {
  return {
    ok: true,
    status: 200,
    text: async () => JSON.stringify(body),
  } as Awaited<ReturnType<typeof fetch>>;
}

beforeEach(() => {
  jest.useFakeTimers();
  requests.mockReset();
  setBaseUrl("https://fixture.example");
  setAuthToken("app-session");
});

afterEach(() => {
  jest.useRealTimers();
  setAuthToken(null);
});

describe("runPluginAction", () => {
  it("waits out a sync action that takes longer than other requests may", async () => {
    requests.mockImplementation(answerAfter(110_000, "Sent 12 tracks"));

    const run = runPluginAction(SYNC_TO_BOX, { playlistId: "flow-1" });
    await jest.advanceTimersByTimeAsync(110_000);

    await expect(run).resolves.toBe("Sent 12 tracks");
    expect(requests).toHaveBeenCalledWith(
      "https://fixture.example/api/plugins/send-to-box/actions/send",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ playlistId: "flow-1" }),
      }),
    );
  });
});

describe("getPluginActions", () => {
  it("says whether a plugin groups albums", async () => {
    requests.mockResolvedValue(
      answer({ actions: [SYNC_TO_BOX], albumGroups: true }),
    );

    await expect(getPluginActions()).resolves.toEqual({
      actions: [SYNC_TO_BOX],
      albumGroups: true,
    });
  });

  it("reads no actions and no album groups from an empty answer", async () => {
    requests.mockResolvedValue(answer({}));

    await expect(getPluginActions()).resolves.toEqual({
      actions: [],
      albumGroups: false,
    });
  });
});

describe("getAlbumGroups", () => {
  it("asks for the Library album's groups by its id", async () => {
    const groups = {
      tab: "By work",
      groups: [{ title: "Symphony No. 4", tracks: [{ trackId: 101 }] }],
    };
    requests.mockResolvedValue(answer(groups));

    await expect(getAlbumGroups("14")).resolves.toEqual(groups);
    expect(requests).toHaveBeenCalledWith(
      "https://fixture.example/api/plugins/album-groups/14",
      expect.objectContaining({ method: "GET" }),
    );
  });
});

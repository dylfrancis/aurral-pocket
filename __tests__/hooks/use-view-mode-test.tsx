// Each test loads its own copy of the hook, as a fresh launch does: the hook
// keeps what it read for the rest of the run. RNTL's pure entry is used
// because the default one registers cleanup hooks, which can't run mid-test.
type Modules = {
  AsyncStorage: typeof import("@react-native-async-storage/async-storage").default;
  rntl: typeof import("@testing-library/react-native/pure");
  useViewMode: typeof import("@/hooks/use-view-mode").useViewMode;
};

let launched: Modules | null = null;

function launch(): Modules {
  jest.resetModules();
  launched = {
    AsyncStorage: require("@react-native-async-storage/async-storage"),
    rntl: require("@testing-library/react-native/pure"),
    useViewMode: require("@/hooks/use-view-mode").useViewMode,
  };
  return launched;
}

afterEach(async () => {
  await launched?.rntl.cleanup();
  launched = null;
});

describe("useViewMode", () => {
  it("opens in the default view, then in the one picked before the relaunch", async () => {
    const first = launch();
    const before = await first.rntl.renderHook(() =>
      first.useViewMode("library-playlists", "list"),
    );
    expect(before.result.current[0]).toBe("list");
    await first.rntl.act(async () => before.result.current[1]("grid"));
    const stored = await first.AsyncStorage.getItem("view_modes");
    await first.rntl.cleanup();

    const second = launch();
    await second.AsyncStorage.setItem("view_modes", stored ?? "{}");
    const after = await second.rntl.renderHook(() =>
      second.useViewMode("library-playlists", "list"),
    );

    await second.rntl.waitFor(() =>
      expect(after.result.current[0]).toBe("grid"),
    );
  });

  it("switches every open screen that shares the key, and no other", async () => {
    const { rntl, useViewMode } = launch();
    const tab = await rntl.renderHook(() =>
      useViewMode("library-playlists", "list"),
    );
    const library = await rntl.renderHook(() =>
      useViewMode("library-playlists", "list"),
    );
    const artists = await rntl.renderHook(() =>
      useViewMode("library-artists", "list"),
    );

    await rntl.act(async () => tab.result.current[1]("grid"));

    expect(tab.result.current[0]).toBe("grid");
    expect(library.result.current[0]).toBe("grid");
    expect(artists.result.current[0]).toBe("list");
  });
});

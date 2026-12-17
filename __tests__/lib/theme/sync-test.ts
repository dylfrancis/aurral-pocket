let mockSaved: ThemeDocument | null = null;
const mockGet = jest.fn(async () => ({ theme: mockSaved }));
const mockPut = jest.fn(async (theme: ThemeDocument) => {
  mockSaved = theme;
  return { theme };
});
jest.mock("@/lib/api/me", () => ({
  getMyTheme: () => mockGet(),
  updateMyTheme: (theme: ThemeDocument) => mockPut(theme),
}));

let mockUserId = 1;
jest.mock("@/lib/accounts", () => ({
  activeAccount: () => ({ userId: mockUserId }),
  isSyncingSettings: () => false,
}));

import AsyncStorage from "@react-native-async-storage/async-storage";
import { setAuthToken } from "@/lib/api/client";
import { AppStorage } from "@/lib/storage";
import { DEFAULT_THEME_SETTINGS } from "@/lib/theme/document";
import {
  getThemeSettings,
  openAccountTheme,
  themeSettingsWritten,
} from "@/lib/theme/store";
import {
  chooseTheme,
  startThemeSync,
  stopThemeSync,
  syncTheme,
} from "@/lib/theme/sync";
import type { Theme, ThemeDocument } from "@/lib/types/theme";

const DEFAULTS = DEFAULT_THEME_SETTINGS.document;
const dusk: Theme = {
  id: "custom-dusk",
  name: "Dusk",
  dark: { background: "#1b1d2a", accent: "#c3a6ff" },
};

const shown = () => getThemeSettings().document;

/** Holds the next answer back until it's called. */
function holdAnswer(mock: jest.Mock) {
  const answer = mock.getMockImplementation()!;
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  mock.mockImplementationOnce(async (...args) => {
    await held;
    return answer(...args);
  });
  return release;
}

beforeEach(async () => {
  jest.clearAllMocks();
  mockSaved = null;
  mockUserId = 1;
  await AsyncStorage.clear();
  await openAccountTheme();
});

it("shows the account's theme, custom themes included", async () => {
  mockSaved = {
    ...DEFAULTS,
    themeId: dusk.id,
    appearance: "dark",
    themes: [dusk],
  };

  await syncTheme();

  expect(shown()).toEqual(mockSaved);
  expect(mockPut).not.toHaveBeenCalled();
});

it("saves nothing to an account with no theme until one is chosen here", async () => {
  await syncTheme();
  expect(mockPut).not.toHaveBeenCalled();

  chooseTheme({ themeId: "nord" });
  await syncTheme();

  expect(mockSaved).toEqual({ ...DEFAULTS, themeId: "nord" });
});

it("changes only what was chosen, keeping what the web saved meanwhile", async () => {
  mockSaved = DEFAULTS;
  await syncTheme();
  mockSaved = { ...DEFAULTS, matchArtwork: false, themes: [dusk] };

  chooseTheme({ appearance: "light" });
  await syncTheme();

  const merged = {
    ...DEFAULTS,
    appearance: "light",
    matchArtwork: false,
    themes: [dusk],
  };
  expect(mockSaved).toEqual(merged);
  expect(shown()).toEqual(merged);
});

it("keeps a choice made offline, through a relaunch, and sends it later", async () => {
  mockSaved = { ...DEFAULTS, themeId: "gruvbox" };
  mockGet.mockRejectedValueOnce(new Error("offline"));
  chooseTheme({ themeId: "nord" });
  await syncTheme();
  await themeSettingsWritten();
  expect(shown().themeId).toBe("nord");

  await openAccountTheme();
  await syncTheme();

  expect(mockSaved.themeId).toBe("nord");
  expect(shown().themeId).toBe("nord");
  expect((await AppStorage.getAccountTheme())?.unsent).toEqual({});
});

it("doesn't go back to an earlier choice while its save is on the way", async () => {
  const answerFirst = holdAnswer(mockPut);
  chooseTheme({ themeId: "nord" });
  await new Promise((resolve) => setTimeout(resolve, 0));
  chooseTheme({ themeId: "github" });
  const seen: string[] = [];

  answerFirst();
  await Promise.resolve().then(() => seen.push(shown().themeId));
  await syncTheme();

  expect([...seen, shown().themeId]).toEqual(["github", "github"]);
  expect(mockSaved?.themeId).toBe("github");
});

it("drops an answer for an account that was left", async () => {
  mockSaved = { ...DEFAULTS, themeId: "nord" };
  const answer = holdAnswer(mockGet);
  const syncing = syncTheme();
  // As leaving a session does.
  setAuthToken(null);

  answer();
  await syncing;

  expect(shown()).toEqual(DEFAULTS);
});

it("asks nothing for the server's own API key, which has no theme", async () => {
  mockUserId = 0;

  chooseTheme({ themeId: "nord" });
  await syncTheme();

  expect(mockGet).not.toHaveBeenCalled();
});

describe("turned off", () => {
  beforeEach(() => stopThemeSync());

  it("leaves the phone and the account each with its own theme", async () => {
    mockSaved = { ...DEFAULTS, themeId: "gruvbox" };

    chooseTheme({ themeId: "nord" });
    await syncTheme();

    expect(shown().themeId).toBe("nord");
    expect(mockSaved.themeId).toBe("gruvbox");
  });

  it("goes back to the account's theme once on again", async () => {
    mockSaved = { ...DEFAULTS, themeId: "gruvbox" };
    chooseTheme({ themeId: "nord" });

    await startThemeSync();

    expect(getThemeSettings()).toMatchObject({
      syncs: true,
      document: { themeId: "gruvbox" },
    });
  });

  it("gives this phone's theme to an account with none once on again", async () => {
    chooseTheme({ themeId: "nord" });

    await startThemeSync();

    expect(mockSaved?.themeId).toBe("nord");
    expect(shown().themeId).toBe("nord");
  });

  it("stays off when Aurral can't be reached", async () => {
    mockGet.mockRejectedValueOnce(new Error("offline"));

    await expect(startThemeSync()).rejects.toThrow("offline");

    expect(getThemeSettings().syncs).toBe(false);
  });
});

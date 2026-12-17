import { Appearance } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { FIRST_ACCOUNT_ID, setActiveScope } from "@/lib/account-scope";
import { AppStorage } from "@/lib/storage";
import { DEFAULT_THEME_SETTINGS } from "@/lib/theme/document";
import { getThemeSettings, openAccountTheme } from "@/lib/theme/store";
import type { Theme, ThemeSettings } from "@/lib/types/theme";

const setColorScheme = jest
  .spyOn(Appearance, "setColorScheme")
  .mockImplementation(() => {});

const dusk: Theme = {
  id: "custom-dusk",
  name: "Dusk",
  dark: { background: "#1b1d2a", accent: "#c3a6ff" },
};
const dawn: Theme = { ...dusk, id: "custom-dawn", name: "Dawn" };

const withTheme = (
  document: Partial<ThemeSettings["document"]>,
): ThemeSettings => ({
  ...DEFAULT_THEME_SETTINGS,
  document: { ...DEFAULT_THEME_SETTINGS.document, ...document },
});

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
});

afterEach(() =>
  setActiveScope({ accountId: FIRST_ACCOUNT_ID, serverId: FIRST_ACCOUNT_ID }),
);

// React Native forgets the app's light or dark choice between launches.
it.each([
  ["dark", "dark"],
  ["light", "light"],
  ["system", "unspecified"],
] as const)(
  "puts a stored %s back in force as the account opens",
  async (appearance, scheme) => {
    await AppStorage.setAccountTheme(withTheme({ appearance }));

    await openAccountTheme();

    expect(setColorScheme).toHaveBeenLastCalledWith(scheme);
  },
);

it("starts a new account from the theme last shown, but not its other custom ones or unsent choices", async () => {
  await AppStorage.setAccountTheme({
    ...withTheme({ themeId: dusk.id, themes: [dusk, dawn] }),
    accent: "#84cc16",
    unsent: { themeId: dusk.id },
  });
  await openAccountTheme();

  setActiveScope({ accountId: "2", serverId: "2" });
  await openAccountTheme();

  expect(getThemeSettings()).toEqual({
    ...withTheme({ themeId: dusk.id, themes: [dusk] }),
    accent: "#84cc16",
  });
});

it("falls back to the default theme once a stored custom one is unreadable", async () => {
  await AsyncStorage.setItem(
    "account_theme",
    JSON.stringify({
      ...withTheme({ themeId: dusk.id }),
      document: {
        ...withTheme({ themeId: dusk.id }).document,
        themes: [{ ...dusk, dark: { background: "red", accent: "#fff" } }],
      },
    }),
  );

  await openAccountTheme();

  expect(getThemeSettings().document).toEqual(DEFAULT_THEME_SETTINGS.document);
});

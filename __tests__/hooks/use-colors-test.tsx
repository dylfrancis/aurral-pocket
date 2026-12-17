import { act, renderHook } from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useColors, useHeaderColors } from "@/hooks/use-colors";
import { useNavigationTheme } from "@/hooks/use-navigation-theme";
import { openAccountTheme, setAccent } from "@/lib/theme/store";
import { chooseTheme } from "@/lib/theme/sync";

beforeEach(async () => {
  await AsyncStorage.clear();
  await openAccountTheme();
});

// Every navigator, in hidden tabs too, redraws with a new object from these,
// and in Immersive mode each song brings a new accent.
it("gives the navigators the same colors through a change of accent alone", async () => {
  const { result } = await renderHook(() => ({
    accent: useColors().brand,
    header: useHeaderColors(),
    theme: useNavigationTheme(),
  }));
  const before = result.current;

  await act(async () => setAccent("#84cc16"));
  expect(result.current.accent).not.toBe(before.accent);
  expect(result.current.header).toBe(before.header);
  expect(result.current.theme).toBe(before.theme);

  await act(async () => chooseTheme({ themeId: "nord" }));
  expect(result.current.header).not.toEqual(before.header);
  expect(result.current.theme.colors).not.toEqual(before.theme.colors);
});

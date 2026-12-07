let mockHeaderHeight = 0;
let mockEndTransition: (event: { data: { closing: boolean } }) => void;
const mockNavigation = {
  addListener: (_type: string, listener: typeof mockEndTransition) => {
    mockEndTransition = listener;
    return () => {};
  },
};
jest.mock("expo-router", () => ({ useNavigation: () => mockNavigation }));
jest.mock("expo-router/react-navigation", () => ({
  useHeaderHeight: () => mockHeaderHeight,
}));
jest.mock("@/constants/navigation", () => ({ HAS_LIQUID_GLASS: true }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 62, bottom: 0, left: 0, right: 0 }),
}));

import { act, renderHook } from "@testing-library/react-native";
import { useHeroBleed } from "@/hooks/use-hero-bleed";

async function openPage() {
  mockHeaderHeight = 100.67;
  const { result, rerender } = await renderHook(() => useHeroBleed());
  return {
    result,
    reportHeight: async (height: number) => {
      mockHeaderHeight = height;
      await rerender(undefined);
    },
  };
}

it("holds the photo still through the heights reported while the page slides in", async () => {
  // As an iPhone 17 reports them: a guess, the last screen's large title, then
  // the page's own header.
  const { result, reportHeight } = await openPage();
  const bleeds = [result.current];
  for (const height of [168, 116]) {
    await reportHeight(height);
    bleeds.push(result.current);
  }
  await act(async () => mockEndTransition({ data: { closing: false } }));

  expect([...bleeds, result.current]).toEqual([116, 116, 116, 116]);
});

it("takes the measured height once the page has opened, and keeps it under another page", async () => {
  const { result, reportHeight } = await openPage();

  await reportHeight(140);
  await act(async () => mockEndTransition({ data: { closing: false } }));
  expect(result.current).toBe(140);

  await reportHeight(192);
  await act(async () => mockEndTransition({ data: { closing: true } }));
  expect(result.current).toBe(140);
});

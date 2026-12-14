type TransitionListener = (event: { data: { closing: boolean } }) => void;

let mockHeaderHeight = 0;
const mockListeners: Record<string, TransitionListener> = {};
const mockNavigation = {
  addListener: (type: string, listener: TransitionListener) => {
    mockListeners[type] = listener;
    return () => {};
  },
};
jest.mock("expo-router", () => ({ useNavigation: () => mockNavigation }));
jest.mock("expo-router/react-navigation", () => ({
  ...jest.requireActual("expo-router/react-navigation"),
  useHeaderHeight: () => mockHeaderHeight,
}));
jest.mock("@/constants/navigation", () => ({ HAS_LIQUID_GLASS: true }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 62, bottom: 0, left: 0, right: 0 }),
}));

import { PixelRatio } from "react-native";
import { act, renderHook } from "@testing-library/react-native";
import { IS_IOS } from "@/constants/platform";
import { useHeroBleed } from "@/hooks/use-hero-bleed";

// An iPhone 17's screen.
beforeEach(() => jest.spyOn(PixelRatio, "get").mockReturnValue(3));

async function openPage() {
  // The navigator's guess, as an iPhone 17 reports it before iOS lays out the
  // header.
  mockHeaderHeight = 100.66666666666666;
  const { result, rerender } = await renderHook(() => useHeroBleed());
  return {
    result,
    reportHeight: async (height: number) => {
      mockHeaderHeight = height;
      await rerender(undefined);
    },
  };
}

function transition(
  type: "transitionStart" | "transitionEnd",
  closing = false,
) {
  return act(async () => mockListeners[type]?.({ data: { closing } }));
}

it("holds the photo still through the heights reported while the page slides in", async () => {
  // As an iPhone 17 reports them: a guess, the last screen's large title, then
  // the page's own header.
  const { result, reportHeight } = await openPage();
  await transition("transitionStart");
  const bleeds = [result.current];
  for (const height of [168, 116]) {
    await reportHeight(height);
    bleeds.push(result.current);
  }
  await transition("transitionEnd");

  expect([...bleeds, result.current]).toEqual([116, 116, 116, 116]);
});

it("takes the measured height once the page has opened, and keeps it under another page", async () => {
  const { result, reportHeight } = await openPage();

  await reportHeight(140);
  await transition("transitionEnd");
  expect(result.current).toBe(140);

  await transition("transitionStart", true);
  await reportHeight(192);
  await transition("transitionEnd", true);
  expect(result.current).toBe(140);
});

// The navigator's guess is iOS's.
(IS_IOS ? it : it.skip)(
  "waits for iOS's height when the page shows at once, as a link that switches tabs opens it",
  async () => {
    const { result, reportHeight } = await openPage();

    await act(async () => {
      mockListeners.transitionStart?.({ data: { closing: false } });
      mockListeners.transitionEnd?.({ data: { closing: false } });
    });
    expect(result.current).toBe(116);

    await reportHeight(140);
    expect(result.current).toBe(140);
  },
);

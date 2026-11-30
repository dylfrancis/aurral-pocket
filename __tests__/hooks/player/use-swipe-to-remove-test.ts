// Animations jump to their target, and each one's end lands at once.
jest.mock("react-native-reanimated", () => {
  const { useRef } = require("react");
  const jump = (
    target: number,
    _config: unknown,
    onLand?: (finished: boolean) => void,
  ) => {
    onLand?.(true);
    return target;
  };
  return {
    Easing: { bezier: () => (t: number) => t },
    useReducedMotion: () => false,
    useSharedValue: (initial: unknown) => {
      const ref = useRef(null);
      if (ref.current === null) {
        let current = initial;
        ref.current = {
          get: () => current,
          set: (next: unknown) => (current = next),
        };
      }
      return ref.current;
    },
    useAnimatedStyle: (fn: () => object) => fn(),
    withSpring: jump,
    withTiming: jump,
  };
});
jest.mock("react-native-worklets", () => ({
  scheduleOnRN: (fn: (...args: unknown[]) => unknown, ...args: unknown[]) =>
    fn(...args),
}));
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: { Heavy: "heavy", Light: "light" },
}));

import { act, renderHook } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import { useSwipeToRemove } from "@/hooks/player/use-swipe-to-remove";

type Gesture = { translationX: number; velocityX?: number };
type Handler = (event: Gesture & { canceled?: boolean }) => void;

const ROW = 390;
const ACTION = 88;

async function renderSwipe() {
  const onRemove = jest.fn();
  const utils = await renderHook(() =>
    useSwipeToRemove(onRemove, { actionWidth: ACTION }),
  );
  await act(async () =>
    utils.result.current.onLayout({
      nativeEvent: { layout: { width: ROW, height: 60 } },
    } as never),
  );
  const handlers = () =>
    utils.result.current.panConfig as unknown as Record<
      "onActivate" | "onUpdate" | "onDeactivate",
      Handler
    >;
  const swipe = async ({ translationX, velocityX = 0 }: Gesture) => {
    await act(async () => {
      handlers().onActivate({ translationX: 0 });
      handlers().onUpdate({ translationX });
      handlers().onDeactivate({ translationX, velocityX });
    });
  };
  // Read from a fresh render: setting a shared value doesn't re-render.
  const offset = async () => {
    await utils.rerender(undefined);
    const style = utils.result.current.contentStyle as unknown as {
      transform: { translateX: number }[];
    };
    return style.transform[0].translateX;
  };
  const height = async () => {
    await utils.rerender(undefined);
    return (utils.result.current.rowStyle as { height?: number }).height;
  };
  return { ...utils, onRemove, swipe, offset, height };
}

beforeEach(() => jest.clearAllMocks());

it("slides the row all the way off past halfway, collapses it, then removes it", async () => {
  const { swipe, offset, height, onRemove } = await renderSwipe();

  await swipe({ translationX: -ROW * 0.6 });

  expect(await offset()).toBe(-ROW);
  expect(await height()).toBe(0);
  expect(onRemove).toHaveBeenCalledTimes(1);
  expect(Haptics.impactAsync).toHaveBeenCalledWith("heavy");
});

it("removes a song flicked away short of halfway", async () => {
  const { swipe, offset, onRemove } = await renderSwipe();

  await swipe({ translationX: -60, velocityX: -1500 });

  expect(await offset()).toBe(-ROW);
  expect(onRemove).toHaveBeenCalledTimes(1);
});

it.each([
  {
    case: "past half the action",
    translationX: -60,
    velocityX: 0,
    rest: -ACTION,
  },
  {
    case: "on a flick, however short",
    translationX: -20,
    velocityX: -800,
    rest: -ACTION,
  },
  {
    case: "short of half the action",
    translationX: -30,
    velocityX: 0,
    rest: 0,
  },
])(
  "short of halfway, rests $rest $case and keeps the song",
  async ({ translationX, velocityX, rest }) => {
    const { swipe, offset, onRemove } = await renderSwipe();

    await swipe({ translationX, velocityX });

    expect(await offset()).toBe(rest);
    expect(onRemove).not.toHaveBeenCalled();
  },
);

it("slides an open row off from its Remove, then removes it", async () => {
  const { result, swipe, offset, onRemove } = await renderSwipe();
  await swipe({ translationX: -60 });
  expect(result.current.open).toBe(true);

  await act(async () => result.current.remove());

  expect(await offset()).toBe(-ROW);
  expect(onRemove).toHaveBeenCalledTimes(1);
});

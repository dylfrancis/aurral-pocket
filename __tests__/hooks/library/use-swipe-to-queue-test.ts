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
  ImpactFeedbackStyle: { Medium: "medium", Light: "light" },
}));

import { act, renderHook } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import { useSwipeToQueue } from "@/hooks/library/use-swipe-to-queue";

type Gesture = { translationX: number; velocityX?: number };
type Handler = (event: Gesture & { canceled?: boolean }) => void;

const ROW = 390;
const ACTION = 96;

async function renderSwipe(rowKey = "72") {
  const onQueue = jest.fn();
  const utils = await renderHook(
    ({ songKey, enabled }: { songKey: string; enabled?: boolean }) =>
      useSwipeToQueue(onQueue, {
        actionWidth: ACTION,
        rowKey: songKey,
        enabled,
      }),
    {
      initialProps: { songKey: rowKey } as {
        songKey: string;
        enabled?: boolean;
      },
    },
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
  // Read from the latest render: setting a shared value doesn't re-render.
  const offset = () => {
    const style = utils.result.current.contentStyle as unknown as {
      transform: { translateX: number }[];
    };
    return style.transform[0].translateX;
  };
  return { ...utils, onQueue, swipe, offset };
}

beforeEach(() => jest.clearAllMocks());

it.each([
  { side: "right", translationX: ROW * 0.4, place: "next" },
  { side: "left", translationX: -ROW * 0.4, place: "last" },
])(
  "swiped $side past a third of the row, queues the song $place and springs back",
  async ({ translationX, place }) => {
    const { swipe, offset, rerender, result, onQueue } = await renderSwipe();

    await swipe({ translationX });
    await rerender({ songKey: "72" });

    expect(onQueue).toHaveBeenCalledTimes(1);
    expect(onQueue).toHaveBeenCalledWith(place);
    expect(offset()).toBe(0);
    expect(result.current.open).toBe(false);
    expect(Haptics.impactAsync).toHaveBeenCalledWith("medium");
  },
);

it("queues a song let go once it has tapped, though drifting back", async () => {
  const { swipe, onQueue } = await renderSwipe();

  await swipe({ translationX: ROW * 0.4, velocityX: -400 });

  expect(onQueue).toHaveBeenCalledWith("next");
});

it("queues a song flicked short of a third of the row", async () => {
  const { swipe, onQueue } = await renderSwipe();

  await swipe({ translationX: 60, velocityX: 1500 });

  expect(onQueue).toHaveBeenCalledWith("next");
});

it.each([
  { case: "right past half the action", translationX: 60, rest: ACTION },
  { case: "left past half the action", translationX: -60, rest: -ACTION },
  {
    case: "on a flick, however short",
    translationX: 20,
    velocityX: 800,
    rest: ACTION,
  },
  { case: "short of half the action", translationX: 30, rest: 0 },
])(
  "short of a third of the row, rests at $rest $case and queues nothing",
  async ({ translationX, velocityX, rest }) => {
    const { swipe, offset, rerender, result, onQueue } = await renderSwipe();

    await swipe({ translationX, velocityX });
    await rerender({ songKey: "72" });

    expect(offset()).toBe(rest);
    expect(result.current.open).toBe(rest !== 0);
    expect(onQueue).not.toHaveBeenCalled();
  },
);

it("queues the song from an open row's button and closes the row", async () => {
  const { swipe, offset, rerender, result, onQueue } = await renderSwipe();
  await swipe({ translationX: -60 });

  await act(async () => result.current.queueFromButton("last"));
  await rerender({ songKey: "72" });

  expect(onQueue).toHaveBeenCalledWith("last");
  expect(offset()).toBe(0);
  expect(result.current.open).toBe(false);
});

it("closes the open row when another row is swiped", async () => {
  const first = await renderSwipe("72");
  const second = await renderSwipe("73");
  await first.swipe({ translationX: 60 });

  await second.swipe({ translationX: -20 });
  await first.rerender({ songKey: "72" });

  expect(first.offset()).toBe(0);
  expect(first.result.current.open).toBe(false);
});

it("closes an open row whose song has nothing left to queue", async () => {
  const { swipe, offset, rerender, result } = await renderSwipe();
  await swipe({ translationX: 60 });

  await rerender({ songKey: "72", enabled: false });
  await rerender({ songKey: "72", enabled: false });

  expect(offset()).toBe(0);
  expect(result.current.open).toBe(false);
});

it("shows a row reused for another song closed", async () => {
  const { swipe, offset, rerender, result } = await renderSwipe("72");
  await swipe({ translationX: 60 });

  await rerender({ songKey: "73" });
  // The reset lands after that render, which drew the style before it.
  await rerender({ songKey: "73" });

  expect(offset()).toBe(0);
  expect(result.current.open).toBe(false);
});

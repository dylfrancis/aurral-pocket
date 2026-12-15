import {
  requireOptionalNativeModule,
  type EventSubscription,
} from "expo-modules-core";
import { IS_IOS } from "@/constants/platform";

type BackgroundTimeNativeModule = {
  hold(id: string, ms: number): Promise<void>;
  release(id: string): Promise<void>;
  addListener(
    event: "onEnding",
    listener: (event: { id: string }) => void,
  ): EventSubscription;
};

/** Time for a socket closed on `onEnding` to reach the server first. */
const CLOSE_MS = 1_000;

/** Null where the app was built without it, as in tests. */
const BackgroundTime =
  requireOptionalNativeModule<BackgroundTimeNativeModule>("BackgroundTime");

const endings = new Map<string, () => void>();
let subscription: EventSubscription | null = null;
let holds = 0;

/**
 * Calls `onEnding` once `ms` have passed, or, on iOS, a few seconds before iOS
 * would suspend the app, whichever comes first, and keeps an iPhone running
 * until then. The count is native, since React Native stops JS timers while an
 * Android app is in the background.
 *
 * Returns release, which stops `onEnding` at once. iOS gets its time back a
 * moment later, since it may suspend the app then, and a socket closed just
 * before has to reach the server first.
 */
export function holdBackgroundTime(
  ms: number,
  onEnding: () => void,
): () => void {
  if (!BackgroundTime) return () => {};
  subscription ??= BackgroundTime.addListener("onEnding", ({ id }) =>
    endings.get(id)?.(),
  );
  holds += 1;
  const id = String(holds);
  endings.set(id, onEnding);
  BackgroundTime.hold(id, ms).catch(() => endings.get(id)?.());
  return function release(): void {
    if (!endings.delete(id)) return;
    const giveBack = () => void BackgroundTime.release(id).catch(() => {});
    if (IS_IOS) setTimeout(giveBack, CLOSE_MS);
    else giveBack();
  };
}

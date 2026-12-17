import { Appearance, AppState } from "react-native";
import { ScreenFade } from "@/modules/screen-fade";

/**
 * Turning light or dark goes through the system, which reports back before the
 * app redraws. It reports nothing when the phone already looks that way.
 */
const SCHEME_REPORT_MS = 150;

/** Longer than any slide. Something stuck mid-move can't keep the old colors. */
const LONGEST_HOLD_MS = 3000;

let latest = 0;
let holds = 0;
let waiting: (() => void)[] = [];

/**
 * Has color changes wait while something slides by, which the fade's still
 * picture would leave a ghost of. Returns release.
 */
export function holdColorChanges(): () => void {
  holds += 1;
  let isHeld = true;
  return () => {
    if (!isHeld) return;
    isHeld = false;
    holds -= 1;
    if (holds > 0) return;
    const ready = waiting;
    waiting = [];
    ready.forEach((resume) => resume());
  };
}

/**
 * Runs `change` and fades the screen into what it draws, native bars and
 * controls included. The app redraws once, under a picture of how it looked.
 * Where that can't be, as in the background, `change` still runs.
 */
export async function fadeColors(
  change: () => void,
  { turnsLightOrDark = false } = {},
): Promise<void> {
  if (!ScreenFade || AppState.currentState !== "active") {
    change();
    return;
  }
  latest += 1;
  const turn = latest;
  if (holds > 0) await allReleased();
  const isCovered = await ScreenFade.cover().catch(() => false);
  const reported = turnsLightOrDark ? schemeReported() : null;
  change();
  if (isCovered) {
    await reported;
    await nextFrame();
    await nextFrame();
  }
  // A later change reveals for this one too. An earlier one's picture can still
  // be up when this one got none.
  if (turn === latest) await ScreenFade.reveal().catch(() => {});
}

function allReleased(): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, LONGEST_HOLD_MS);
    waiting.push(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

function schemeReported(): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      subscription.remove();
      resolve();
    };
    const timer = setTimeout(done, SCHEME_REPORT_MS);
    const subscription = Appearance.addChangeListener(done);
  });
}

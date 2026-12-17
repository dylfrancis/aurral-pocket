import { requireOptionalNativeModule } from "expo-modules-core";

type ScreenFadeNativeModule = {
  /**
   * Lays a picture of the screen over the app, which takes no touches. False,
   * with nothing laid, where the app can't be seen or motion is reduced. It
   * fades by itself when no `reveal` follows.
   */
  cover(): Promise<boolean>;
  /** Fades the picture out. */
  reveal(): Promise<void>;
};

/** Null where the app was built without it, as in tests. */
export const ScreenFade =
  requireOptionalNativeModule<ScreenFadeNativeModule>("ScreenFade");

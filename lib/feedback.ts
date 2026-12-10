import * as Burnt from "burnt";
import * as Haptics from "expo-haptics";

/**
 * The text a failure shows: an Error's message, or a string as it is. A lost
 * connection or a server's refusal arrives as an ApiError, whose message is
 * already written to be read.
 */
export function errorMessage(error: unknown): string | undefined {
  if (error instanceof Error) return error.message || undefined;
  if (typeof error === "string") return error || undefined;
  return undefined;
}

/**
 * Says something failed, with the error haptic. Android shows a toast's title
 * alone, so a reason that must be read goes in the title.
 */
export function notifyError(title: string, error?: unknown) {
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  Burnt.toast({ title, message: errorMessage(error), preset: "error" });
}

/** Says something finished, with the success haptic. */
export function notifyDone(title: string, message?: string) {
  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  Burnt.toast({ title, message, preset: "done" });
}

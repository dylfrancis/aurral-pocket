import * as Burnt from "burnt";
import * as Haptics from "expo-haptics";
import { Alert, type AlertButton } from "react-native";
import { IS_IOS } from "@/constants/platform";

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

/**
 * Asks before an action that can't be undone. The title asks the question in
 * title case, naming the action and the item, and the message says what else
 * follows. The heavy tap comes with the destructive button, when it happens.
 */
export function confirmDestructive({
  title,
  message,
  confirm,
  cancel = "Cancel",
  onConfirm,
  further,
  onCancel,
}: {
  title: string;
  message?: string;
  /** The destructive button: a verb such as "Delete". */
  confirm: string;
  cancel?: string;
  onConfirm: () => void;
  /** A second destructive button, for a choice that deletes more. */
  further?: { confirm: string; onConfirm: () => void };
  /** Runs on Cancel, and when Android's alert is dismissed without a choice. */
  onCancel?: () => void;
}) {
  const destructive = (text: string, act: () => void): AlertButton => ({
    text,
    style: "destructive",
    onPress: () => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      act();
    },
  });
  const buttons: AlertButton[] = [
    { text: cancel, style: "cancel", onPress: onCancel },
    destructive(confirm, onConfirm),
  ];
  if (further) {
    // iOS lists them as given, with Cancel last. Android stacks them from the
    // last up. Either way the choice that deletes less comes first. React
    // Native draws only the last destructive button red on iOS: this one.
    buttons.splice(
      IS_IOS ? 2 : 1,
      0,
      destructive(further.confirm, further.onConfirm),
    );
  }
  if (onCancel) Alert.alert(title, message, buttons, { onDismiss: onCancel });
  else Alert.alert(title, message, buttons);
}

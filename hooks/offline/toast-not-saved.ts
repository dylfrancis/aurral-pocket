import { notifyError } from "@/lib/feedback";

/** Android shows a toast's title alone, so the title carries the reason. */
export function toastNotSaved() {
  notifyError(
    "Not saved on this phone",
    "You're offline. What's saved on the phone still plays.",
  );
}

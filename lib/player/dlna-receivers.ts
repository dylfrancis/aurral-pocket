import { createAccountStore } from "@/lib/account-store";
import type { Renderer } from "@/lib/player/dlna";

export const RECEIVERS_KEY = "dlna_receivers";

// Keep device metadata only. Never persist music links or credentials.
function validReceiver(value: unknown): value is Renderer {
  if (!value || typeof value !== "object") return false;
  const entry = value as Partial<Renderer>;
  return (
    typeof entry.name === "string" &&
    typeof entry.location === "string" &&
    typeof entry.endpoint === "string" &&
    typeof entry.service === "string" &&
    (!entry.udn || typeof entry.udn === "string") &&
    !/[?#@]/.test(entry.location + entry.endpoint)
  );
}

export const receivers = createAccountStore<Renderer[]>(
  RECEIVERS_KEY,
  [],
  (value) => (Array.isArray(value) ? value.filter(validReceiver) : []),
);

export function sameReceiver(a: Renderer, b: Renderer) {
  return a.udn && b.udn
    ? a.udn === b.udn
    : a.name === b.name && a.endpoint === b.endpoint;
}

export function rememberReceivers(account: string, found: Renderer[]) {
  return receivers.update(account, (previous) => {
    const next = [...previous];
    for (const device of found) {
      if (!validReceiver(device)) continue;
      const index = next.findIndex(
        (old) => sameReceiver(old, device) || old.endpoint === device.endpoint,
      );
      if (index === -1) next.push(device);
      else next[index] = device;
    }
    return next;
  });
}

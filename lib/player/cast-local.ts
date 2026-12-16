import { fetch } from "expo/fetch";
import { getServerUrl } from "@/lib/api/client";
import { getConnectStatus } from "@/lib/api/connect";
import {
  castLocalAddress,
  normalizeLocalAddress,
} from "@/lib/cast-local-address";
import { notePlayer } from "@/lib/player/player-log";
import { fetchServerHealth } from "@/lib/server-health";
import { timeoutSignal } from "@/lib/timeout-signal";
import { hostOf } from "@/lib/url";

/*
 * Where a Cast device fetches this server's songs from at home. Through an
 * address such as aurral.dev each song goes out to the internet and back, and
 * a speaker that holds only seconds of it moves to the next song at the first
 * stall. So when the server answers on the home network, the device fetches
 * from there instead.
 */

/** One address's answer. Off the home network, a private address hangs. */
const PROBE_TIMEOUT_MS = 1_500;
/** All of it, since the device waits for its first song meanwhile. */
const FIND_TIMEOUT_MS = 4_000;

/** The account's address, and the one at home the device uses instead. */
export type CastLocalBase = { server: string; local: string };

/**
 * Null when the device should use the account's own address: it's already on
 * the home network, or no address at home answers as this server. Never
 * rejects.
 */
export function findCastLocalBase(): Promise<CastLocalBase | null> {
  const server = getServerUrl();
  if (!server || isHomeAddress(server)) return Promise.resolve(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const gaveUp = new Promise<Found>((resolve) => {
    timer = setTimeout(
      () => resolve({ local: null, why: "looking at home took too long" }),
      FIND_TIMEOUT_MS,
    );
  });
  const found = findLocal(server).catch((): Found => ({
    local: null,
    why: "looking at home failed",
  }));
  return Promise.race([found, gaveUp]).then(({ local, why }) => {
    clearTimeout(timer);
    notePlayer(`cast address: ${local ? "home" : "server"}, ${why}`);
    return local ? { server, local } : null;
  });
}

/** The address at home the device uses, or null, and why, for the log. */
type Found = { local: string | null; why: string };

async function findLocal(server: string): Promise<Found> {
  const [health, saved] = await Promise.all([
    fetchServerHealth().catch(() => null),
    castLocalAddress(),
  ]);
  // Without an aurral.dev address the server has no name to check by, so the
  // address the listener gave is taken on their word.
  const instance = health?.connectInstanceId;
  const savedAnswers =
    !!saved && saved !== server && (await answersAs(saved, instance));
  if (savedAnswers) return { local: saved, why: "the one saved" };
  const savedWhy = saved ? "the saved one didn't answer" : "none saved";
  // Only an admin may ask the server for its addresses, which are only worth
  // trying with a name to check them by.
  if (!instance || health?.user?.role !== "admin") {
    return { local: null, why: savedWhy };
  }
  const hints = await getConnectStatus().then(
    (status) => status.lanHints,
    () => [],
  );
  const candidates = hints
    .map(normalizeLocalAddress)
    .filter((hint): hint is string => !!hint && hint !== saved);
  const answers = await Promise.all(
    candidates.map((hint) => answersAs(hint, instance)),
  );
  const local = candidates.find((_, i) => answers[i]) ?? null;
  return local
    ? { local, why: "one the server listed" }
    : {
        local: null,
        why: `${savedWhy}, none of ${candidates.length} the server listed answered`,
      };
}

/**
 * Whether Aurral answers at `base`, as the server named `instance` when
 * there's a name. Its bootstrap is open, so no token or header leaves the
 * phone before the server is known.
 */
async function answersAs(
  base: string,
  instance: string | undefined,
): Promise<boolean> {
  const timeout = timeoutSignal(PROBE_TIMEOUT_MS);
  try {
    const response = await fetch(`${base}/api/health/bootstrap`, {
      redirect: "error",
      signal: timeout.signal,
    });
    if (!response.ok) return false;
    const body = (await response.json()) as {
      appVersion?: unknown;
      connectInstanceId?: unknown;
    };
    return (
      typeof body.appVersion === "string" &&
      (!instance || body.connectInstanceId === instance)
    );
  } catch {
    return false;
  } finally {
    timeout.clear();
  }
}

/** A private IPv4 address or a .local name: the home network already. */
function isHomeAddress(url: string): boolean {
  const host = hostOf(url).replace(/:\d+$/, "");
  if (host === "localhost" || host.endsWith(".local")) return true;
  const octets = host.split(".").map(Number);
  if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n))) {
    return false;
  }
  const [a, b] = octets;
  return (
    a === 10 ||
    a === 127 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254)
  );
}

/** `url` at the address at home, when it's on the server's. */
export function atLocalBase(url: string, { server, local }: CastLocalBase) {
  return url.startsWith(`${server}/`)
    ? `${local}${url.slice(server.length)}`
    : url;
}

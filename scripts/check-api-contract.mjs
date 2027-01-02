#!/usr/bin/env node
/**
 * Verifies every endpoint pocket calls still exists on the Aurral version we
 * target, and that the responses pocket reads still have the shape it expects.
 *
 * Aurral 2.0 moved the weekly-flow router to /playlists and deleted
 * /search/artists. Both were silent: the client kept compiling, and the failure
 * only showed up as a runtime 404 on a user's device. This check turns that
 * class of drift into a red build.
 *
 * How it decides a route is missing
 * ---------------------------------
 * Aurral answers any unmatched /api/* path from a catch-all that returns
 * exactly `{"error":"Not found"}` (backend/server.js). Every real route
 * produces something else — 200, 400 for a bad parameter, 401/403, even 500 —
 * so the check keys off that body rather than the status code. That is what
 * makes synthetic path parameters safe: `/library/artists/<uuid>` answers
 * "Artist not found", which is a route that exists reporting an absent record.
 *
 * Authentication is required, not optional. Routers that apply `requireAuth` at
 * the router level (weeklyFlow) answer 401 for unmatched paths too, which would
 * make every missing route under /playlists look present.
 *
 * How it decides a response shape drifted
 * ---------------------------------------
 * Route existence alone missed #176: Aurral cc9dc1d5 removed the `jobs` array
 * from GET /playlists/status, the route kept answering 200, and the flow
 * detail sheet shipped with an empty track list. So for every GET route that
 * answers 200 with JSON, the check records the body's *shape* — key paths and
 * value types, never values — and compares it against the checked-in baseline
 * in scripts/api-contract-baseline.json.
 *
 * The baseline is tied to the pinned version in .aurral-version. Bumping the
 * pin without regenerating the baseline fails the build, so upstream shape
 * drift lands in the same PR as the bump, as a reviewable diff.
 *
 * A key that disappears or changes type fails the build, with two deliberate
 * tolerances: a key that *appears* is only reported (additions cannot break a
 * reader), and "null" matches any type (fresh-install nullables track timing
 * and provider reachability, not the contract). Parameterized GET routes are
 * excluded — probed with synthetic IDs, their bodies describe nonexistent
 * records — so shape checking covers the routes that answer 200 without real
 * data: status, settings, lists.
 *
 * How it uses Aurral's app contract
 * ---------------------------------
 * Since 2.11.0 Aurral publishes an app contract: a list of routes and fields it
 * promises not to break within a contract version (see CONTRACT). Every probed
 * route that is in the contract is marked as such, the fields it guarantees
 * must be present, and the summary says how much of pocket rests on it. Routes
 * outside it still get the existence and shape checks above.
 *
 * The contract version and feature names come from GET /health/bootstrap and
 * must match what the app knows (SUPPORTED_API_VERSION, ServerFeature), so a
 * new version or a new feature fails the check instead of going unnoticed.
 *
 * How it checks the socket
 * ------------------------
 * Pocket also listens on Aurral's /ws channels, and Aurral accepts any channel
 * name, so a renamed channel or message type would go quiet rather than fail.
 * The check subscribes to every channel in LIVE_MESSAGE_TYPES
 * (lib/types/live.ts) and makes Aurral send each message it can trigger on a
 * fresh container (see LIVE_PROBES). The rest are listed as unprobed.
 *
 * Usage:
 *   AURRAL_URL=http://localhost:3001 node scripts/check-api-contract.mjs
 *
 * Regenerating the baseline (after bumping .aurral-version, or after adding a
 * GET call site) — record against a fresh, onboarded container of the pinned
 * version, exactly like .github/workflows/api-contract.yml starts one:
 *   docker run -d --name aurral -p 3001:3001 ghcr.io/lklynet/aurral:$(cat .aurral-version)
 *   curl -X POST http://localhost:3001/api/onboarding/complete ...   # see workflow
 *   AURRAL_URL=http://localhost:3001 node scripts/check-api-contract.mjs --record
 *
 * The nightly image is published for amd64 only. On Apple silicon, add
 * `--platform linux/amd64` to the docker run.
 *
 * Record right after onboarding, as CI checks. Until the background download
 * worker reports in, GET /playlists/status answers a fallback `worker` without
 * `downloadMetrics`, `lastJobMetrics` and `operationWorker`
 * (backend/services/downloadJobs/downloadWorker.ts). A baseline recorded later
 * has those keys, and CI then fails them as gone.
 *
 * Aurral sends `wrapped` on GET /health/bootstrap only in its Wrapped season:
 * December, or from November 28 on nightly. After recording in season, delete
 * it from the baseline, or CI fails it as gone from January 1.
 */

import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const API_DIR = join(ROOT, "lib", "api");
const BASELINE_PATH = join(ROOT, "scripts", "api-contract-baseline.json");
const PINNED_VERSION = readFileSync(
  join(ROOT, ".aurral-version"),
  "utf8",
).trim();
const RECORD = process.argv.includes("--record");
const BASE = (process.env.AURRAL_URL || "http://localhost:3001").replace(
  /\/+$/,
  "",
);
const USERNAME = process.env.AURRAL_USER || "ci";
const PASSWORD = process.env.AURRAL_PASSWORD || "Ci-Contract-Check-2026!";
const CATCH_ALL = "Not found";

// Stand-ins for path parameters. A route that exists will reject these on their
// merits; only a route that does not exist hits the catch-all.
const SYNTHETIC = {
  uuid: "00000000-0000-0000-0000-000000000000",
  id: "1",
};

/**
 * Query strings for routes that reject a bare probe. GET /library answers 400
 * without `kind` and `pageSize`, GET /requests/page without `view`, and GET
 * /playlists/containing without `artistName` and `trackName`, so a bare probe
 * would drop the route out of shape coverage and out of the app contract's
 * field check. The values mirror what the client sends, so the recorded shape
 * is the envelope pocket actually reads.
 */
const REQUIRED_QUERY = new Map([
  ["GET /library", "kind=artists&pageSize=100"],
  ["GET /requests/page", "view=queue"],
  ["GET /playlists/containing", "artistName=Radiohead&trackName=Nude"],
]);

/**
 * Probed last, for two reasons:
 *   /auth/logout ends the session we authenticated with. Left in file order it
 *   sorts near the front, every later route answers 401, and 401 reads as
 *   "route exists" — the check passes while completely blind.
 *   /auth/login sits behind Aurral's auth rate limiter (10 requests per 15
 *   minutes), and spending that budget early can starve the re-auth retry.
 */
const PROBE_LAST = new Set(["/auth/logout", "/auth/login"]);

/** Re-auth budget, kept well under the server's 10-per-15-minutes. */
const MAX_RELOGINS = 2;

/**
 * Drift we already know about and have not fixed yet. Listed here so the build
 * still fails on anything *new*; delete an entry when its issue closes.
 *
 * Keep this list short. Every entry is a call pocket makes that 404s in
 * production.
 */
const KNOWN_DRIFT = new Map([]);

/**
 * GET routes whose body comes straight from a third party. When Deezer is down
 * these answer 502, which says nothing about Aurral, so a run that can't read
 * one skips its shape instead of failing. A 200 still has to match the baseline.
 */
const THIRD_PARTY_ROUTES = new Set(["GET /discover/playlists"]);

/**
 * Aurral's app contract, version 2, as docs/src/content/docs/api/app-contract.mdx
 * states it at the pinned version. These are the routes Aurral promises apps. Any
 * other route pocket calls can change in any release, so the summary counts
 * how many of pocket's routes the contract covers. Update this with the pin.
 *
 * Each GET route that answers 200 on a fresh install also lists the top-level
 * fields the contract guarantees. They are asserted against the live response
 * on every run that probes the route, including --record. The baseline compare
 * alone would miss the case #176 shipped: if upstream drops one of these and
 * someone regenerates the baseline without reading the diff, the recorded
 * shape and the server agree and the compare passes. This list does not
 * regenerate.
 *
 * A kind ending in "?" may also be null. A kind in place of the field map is
 * the kind of the whole body.
 */
const CONTRACT = new Map([
  ["POST /auth/login", null],
  ["GET /auth/me", { user: "object", expiresAt: "number?" }],
  [
    "GET /health/bootstrap",
    {
      status: "string",
      appVersion: "string",
      authRequired: "boolean",
      onboardingRequired: "boolean",
      api: "object",
    },
  ],
  [
    "GET /discover",
    {
      recommendations: "array",
      recentPicks: "array",
      globalTop: "array",
      basedOn: "array",
      topTags: "array",
      topGenres: "array",
      recommendationCount: "number",
      lastUpdated: "string?",
      configured: "boolean",
      provider: "string",
    },
  ],
  [
    "GET /discover/trending",
    {
      region: "string?",
      updatedAt: "number?",
      songs: "object?",
      genreShare: "object?",
      albums: "array?",
      artists: "array?",
      genres: "array",
    },
  ],
  ["GET /discover/trending/genres/:genreId", null],
  ["GET /search", null],
  ["GET /search/link", null],
  ["GET /artists/:mbid", null],
  ["GET /artists/release-group/:mbid", null],
  [
    "GET /library",
    {
      kind: "string",
      page: "number",
      pageSize: "number",
      total: "number",
      hasMore: "boolean",
      items: "array",
      artists: "array",
      albums: "array",
      tracks: "array",
      genres: "array",
    },
  ],
  ["GET /library/lookup/:mbid", null],
  ["POST /library/lookup/batch", null],
  ["POST /library/albums/lookup/batch", null],
  ["POST /library/albums/request", null],
  ["POST /library/downloads/track", null],
  ["POST /playlists/flows", null],
  [
    "GET /playlists/status",
    {
      flows: "array",
      staticPlaylists: "array",
      stats: "object",
      flowStats: "object",
      worker: "object",
      hint: "object",
    },
  ],
  ["GET /playlists/jobs", null],
  ["GET /requests", "array"],
  [
    "GET /requests/page",
    {
      view: "string",
      items: "array",
      causes: "array",
      cause: "string?",
      total: "number",
      matching: "number",
      filters: "array",
      cancelable: "number",
      paused: "boolean",
    },
  ],
  ["POST /playlists/jobs/cancel", null],
  ["PUT /playlists/worker/settings", null],
  ["POST /playlists/jobs/:jobId/approve", null],
  ["POST /playlists/jobs/:jobId/deny", null],
]);

/**
 * "GET /artists/${mbid}" and "GET /artists/:mbid" -> "GET /artists/:", so a
 * pocket call site and a contract route compare equal whatever the parameter
 * is called.
 */
function routePattern(key) {
  return key.replace(/\$\{[^}]+\}|:[A-Za-z]\w*/g, ":");
}

const CONTRACT_PATTERNS = new Set([...CONTRACT.keys()].map(routePattern));

const LIVE_TIMEOUT_MS = 10_000;

/** The remote playback protocol version pocket says hello with. */
const PLAYER_CONNECT_VERSION = readPlayerConnectVersion();
const CONTRACT_PLAYER = "Aurral Pocket contract check";

/** The roster fields pocket reads for each of the account's players. */
const ROSTER_DEVICE_FIELDS = {
  clientId: "string",
  writerId: "string",
  name: "string",
  kind: "string",
  canSetVolume: "boolean",
  hasQueue: "boolean",
  isPlaying: "boolean",
};

/**
 * How the check makes Aurral send a socket message, keyed "<channel> <type>"
 * and run in this order. A `trigger` route or a `send` message makes Aurral
 * send it; with neither, subscribing does. `check` returns what the message
 * got wrong.
 */
const LIVE_PROBES = new Map([
  [
    "playlists playlist_status",
    {
      check: (message) => {
        const shape = shapeOf(message.status);
        if (kindOf(shape) !== "object") {
          return [`\`status\` is ${kindOf(shape)}, not an object`];
        }
        return contractFieldErrors(
          CONTRACT.get("GET /playlists/status"),
          shape,
        ).map((error) => `\`status\` must carry ${error}`);
      },
    },
  ],
  [
    "player-connect player_roster",
    {
      // Aurral ignores a hello in a protocol version it doesn't speak, and
      // then lists nothing: remote playback would go quiet.
      send: {
        type: "player_hello",
        version: PLAYER_CONNECT_VERSION,
        writerId: CONTRACT_PLAYER,
        name: CONTRACT_PLAYER,
        kind: "mobile",
        canSetVolume: false,
        outputLabel: null,
      },
      check: (message) => {
        if (typeof message.selfClientId !== "string") {
          return ["`selfClientId` must be a string"];
        }
        const self = message.devices?.find?.(
          (device) => device.clientId === message.selfClientId,
        );
        if (!self) {
          return ["`devices` must list the player that said hello"];
        }
        const errors = Object.entries(ROSTER_DEVICE_FIELDS)
          .filter(([field, kind]) => typeof self[field] !== kind)
          .map(([field, kind]) => `\`devices[].${field}\` must be a ${kind}`);
        if (self.writerId !== CONTRACT_PLAYER) {
          errors.push("`devices[].writerId` must be the hello's writerId");
        }
        return errors;
      },
    },
  ],
  [
    "library library_scan_completed",
    {
      trigger: "POST /library/refresh",
      // A fresh container's Library is empty, but a scan the route probes
      // started may run first.
      timeoutMs: 60_000,
    },
  ],
]);

/**
 * The shape of a JSON value, with every concrete value erased:
 *   scalars  -> "string" | "number" | "boolean" | "null"
 *   arrays   -> [] when empty, [<shape of first element>] otherwise
 *   objects  -> { key: <shape>, ... } with keys sorted
 *
 * Arrays are described by their first element only. On the fresh CI container
 * every list is empty anyway, and a merged union of element shapes buys
 * nothing for that cost.
 */
function shapeOf(value) {
  if (value === null) return "null";
  if (Array.isArray(value))
    return value.length === 0 ? [] : [shapeOf(value[0])];
  if (typeof value === "object") {
    const shape = {};
    for (const key of Object.keys(value).sort())
      shape[key] = shapeOf(value[key]);
    return shape;
  }
  return typeof value;
}

function kindOf(shape) {
  if (typeof shape === "string") return shape;
  return Array.isArray(shape) ? "array" : "object";
}

/**
 * Collects the differences between a baseline shape and a probed shape.
 *
 * Failures (`missing`, `changed`) are what breaks a reader: a key that is gone
 * or a value whose type moved under it. Additions cannot break a reader and
 * only land in `added`, so the caller can report them without failing.
 *
 * Null matches any type, in both directions. On a fresh install, nullable
 * fields (`lastUpdated`, `lastFailureAt`, `library.lastScan`) reflect timing
 * and provider reachability, not the contract — a strict rule here would make
 * the build flap. The signal #176 taught us to watch for is a key that is
 * *gone*, and that still fails.
 */
function compareShapes(baseline, probed, path, diff) {
  const baseKind = kindOf(baseline);
  const probedKind = kindOf(probed);

  if (baseKind !== probedKind) {
    if (baseKind === "null" || probedKind === "null") return;
    diff.changed.push(`${path}: ${baseKind} -> ${probedKind}`);
    return;
  }

  if (baseKind === "array") {
    // An empty side means no element was observed on that run, which is an
    // unknown element shape, not a conflicting one.
    if (baseline.length > 0 && probed.length > 0) {
      compareShapes(baseline[0], probed[0], `${path}[]`, diff);
    }
    return;
  }

  if (baseKind === "object") {
    for (const key of Object.keys(baseline)) {
      if (key in probed) {
        compareShapes(baseline[key], probed[key], `${path}.${key}`, diff);
      } else {
        diff.missing.push(`${path}.${key}`);
      }
    }
    for (const key of Object.keys(probed)) {
      if (!(key in baseline)) diff.added.push(`${path}.${key}`);
    }
  }
}

/**
 * Pull every `api.<method>("<path>")` call out of lib/api/*.ts.
 *
 * Hand-rolled rather than a regex because the call sites wrap across lines and
 * carry generic type arguments (`api.put<{ success: boolean }>(`), which a
 * single pattern gets wrong often enough to matter.
 */
function extractPocketRoutes() {
  const methods = ["get", "post", "put", "patch", "delete"];
  const routes = [];
  const unresolved = [];

  for (const file of readdirSync(API_DIR).filter((f) => f.endsWith(".ts"))) {
    const src = readFileSync(join(API_DIR, file), "utf8");

    // Paths are often assembled from a module constant, e.g.
    // `const FLOW = "/playlists"` then `api.get(`${FLOW}/status`)`. Without
    // resolving those the call site does not start with "/" and would be
    // skipped — silently dropping a whole router from the check.
    const consts = new Map();
    const constRe = /^\s*const\s+([A-Za-z_$][\w$]*)\s*=\s*"([^"]*)"\s*;/gm;
    for (const m of src.matchAll(constRe)) consts.set(m[1], m[2]);

    for (const method of methods) {
      // Prettier splits a long chain as `api\n  .post(...)`, so whitespace
      // around the dot must not hide the call from the check.
      const needle = new RegExp(String.raw`\bapi\s*\.\s*${method}\b`, "g");
      for (;;) {
        const match = needle.exec(src);
        if (match === null) break;
        const from = match.index + match[0].length;

        // Skip ahead to the argument list, stepping over any generic args.
        const open = src.indexOf("(", from);
        if (open === -1) break;

        // The path is the first string literal after the paren. Anything else
        // in between (whitespace, newlines) is not a quote character.
        let i = open + 1;
        while (i < src.length && /\s/.test(src[i])) i++;
        const quote = src[i];
        if (quote !== '"' && quote !== "'" && quote !== "`") continue;

        const end = src.indexOf(quote, i + 1);
        if (end === -1) continue;

        // Substitute known module constants before deciding whether this looks
        // like a path.
        const raw = src
          .slice(i + 1, end)
          .replace(/\$\{([A-Za-z_$][\w$]*)\}/g, (match, name) =>
            consts.has(name) ? consts.get(name) : match,
          );

        if (!raw.startsWith("/")) {
          // Never skip quietly. If this is a real endpoint the check would
          // stop covering it while still reporting a pass.
          unresolved.push({ method: method.toUpperCase(), raw, file });
          continue;
        }

        routes.push({ method: method.toUpperCase(), raw, file });
      }
    }
  }

  if (unresolved.length > 0) {
    console.error(
      "FAIL: could not resolve these call sites to a concrete path. Add the " +
        "module constant, or the endpoint silently stops being checked:",
    );
    for (const r of unresolved) {
      console.error(`  ${r.method} ${r.raw}  [${r.file}]`);
    }
    process.exit(1);
  }

  return routes;
}

/**
 * `/library/artists/${mbid}` -> `/library/artists/<uuid>`.
 *
 * Picks a UUID for anything named like an mbid and a plain integer otherwise,
 * because Aurral validates MBID shape up front and would answer 400 for a
 * non-UUID — still "exists", but it muddies the output.
 */
function concretize(raw) {
  return raw.replace(/\$\{([^}]+)\}/g, (_match, expr) =>
    /mbid|uuid/i.test(expr) ? SYNTHETIC.uuid : SYNTHETIC.id,
  );
}

async function request(method, path, token) {
  const headers = { Authorization: `Bearer ${token}` };
  // Send a body on writes so a route that validates its input answers 400
  // rather than throwing, which keeps the output readable.
  if (method !== "GET" && method !== "DELETE") {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body:
      method === "GET" || method === "DELETE" ? undefined : JSON.stringify({}),
    redirect: "manual",
  });

  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  return { status: res.status, body, location: res.headers.get("location") };
}

async function login() {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: USERNAME, password: PASSWORD }),
  });
  if (res.status === 429) {
    throw new Error(
      "Login rate-limited (429). Aurral allows 10 logins per 15 minutes — " +
        "start a fresh container rather than re-running against a used one.",
    );
  }
  if (!res.ok) {
    throw new Error(
      `Login failed (${res.status}). Is the Aurral container onboarded?`,
    );
  }
  const { token } = await res.json();
  if (!token) throw new Error("Login succeeded but returned no token.");
  return token;
}

function matchesKind(got, spec) {
  return (
    got === spec.replace(/\?$/, "") || (spec.endsWith("?") && got === "null")
  );
}

/** Each contract field `shape` lacks, or carries as the wrong kind. */
function contractFieldErrors(fields, shape) {
  const errors = [];
  for (const [field, spec] of Object.entries(fields)) {
    const got = field in shape ? kindOf(shape[field]) : undefined;
    if (!matchesKind(got, spec)) {
      errors.push(`\`${field}\` (${spec}); got ${got ?? "no such key"}`);
    }
  }
  return errors;
}

/**
 * Returns true on failure. Runs in both modes — see CONTRACT. Only routes
 * pocket probes are checked: the contract covers routes pocket never calls.
 */
function checkContractFields(shapes, probed) {
  let failed = false;
  for (const [key, fields] of CONTRACT) {
    if (fields === null || !probed.has(key)) continue;
    const shape = shapes.get(key);
    if (shape === undefined) {
      console.error(
        `\nFAIL: ${key} did not answer 200 with JSON, so the fields the app ` +
          "contract guarantees cannot be verified.",
      );
      failed = true;
      continue;
    }
    if (typeof fields === "string") {
      if (!matchesKind(kindOf(shape), fields)) {
        console.error(
          `\nFAIL: ${key} must answer with a JSON ${fields}; got ` +
            `${kindOf(shape)}. Aurral's app contract guarantees it.`,
        );
        failed = true;
      }
      continue;
    }
    for (const error of contractFieldErrors(fields, shape)) {
      console.error(
        `\nFAIL: ${key} must carry ${error}. Aurral's app contract ` +
          "guarantees it — see #176.",
      );
      failed = true;
    }
  }
  return failed;
}

/**
 * The contract version and feature names pocket knows, read from the app's own
 * source so this check and the app cannot disagree.
 */
function readPocketContract() {
  const health = readFileSync(join(API_DIR, "health.ts"), "utf8");
  const version = Number(
    /export const SUPPORTED_API_VERSION = (\d+);/.exec(health)?.[1],
  );
  const auth = readFileSync(join(ROOT, "lib", "types", "auth.ts"), "utf8");
  const union = /export type ServerFeature =([^;]+);/.exec(auth)?.[1] ?? "";
  const features = [...union.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  if (!Number.isInteger(version) || features.length === 0) {
    console.error(
      "FAIL: could not read SUPPORTED_API_VERSION from lib/api/health.ts or " +
        "ServerFeature from lib/types/auth.ts. Update readPocketContract.",
    );
    process.exit(1);
  }
  return { version, features };
}

/**
 * Returns true on failure. Runs in both modes.
 *
 * The app never hides a screen over a feature name. This check is how pocket
 * learns that Aurral changed what it promises: a new contract version, a
 * feature it dropped, or a feature pocket has not adopted yet. On the advisory
 * run against Aurral `latest`, a failure here lands in the api-drift issue.
 */
async function checkContractVersion(token) {
  const pocket = readPocketContract();
  const { status, body } = await request("GET", "/api/health/bootstrap", token);
  const api = body?.api;
  if (status !== 200 || !api) {
    console.error(
      "\nFAIL: GET /health/bootstrap carries no `api` block, so the app " +
        "contract version and features cannot be read.",
    );
    return true;
  }

  let failed = false;
  if (api.version !== pocket.version) {
    console.error(
      `\nFAIL: Aurral serves app contract version ${api.version}, and pocket ` +
        `supports ${pocket.version}. Connect refuses this server until pocket ` +
        "adopts the new version and raises SUPPORTED_API_VERSION.",
    );
    failed = true;
  }

  if (!Array.isArray(api.features)) {
    console.error(
      "\nFAIL: GET /health/bootstrap carries no `api.features` list, so the " +
        "app contract features cannot be compared.",
    );
    return true;
  }
  const served = new Set(api.features);
  const dropped = pocket.features.filter((name) => !served.has(name));
  const unknown = api.features.filter(
    (name) => !pocket.features.includes(name),
  );
  if (dropped.length > 0) {
    console.error(
      `\nFAIL: Aurral no longer lists ${dropped.join(", ")}. Stop using the ` +
        "routes behind each one, then remove it from ServerFeature.",
    );
    failed = true;
  }
  if (unknown.length > 0) {
    console.error(
      `\nFAIL: Aurral lists ${unknown.join(", ")}, which pocket does not know ` +
        "yet. Adopt each one, or add it to ServerFeature in " +
        "lib/types/auth.ts to record that it was reviewed.",
    );
    failed = true;
  }
  if (!failed) {
    console.log(
      `App contract version ${api.version}; pocket knows all ` +
        `${api.features.length} features Aurral lists.`,
    );
  }
  return failed;
}

/** LIVE_MESSAGE_TYPES from lib/types/live.ts: channel -> message types. */
function readPocketLiveChannels() {
  const src = readFileSync(join(ROOT, "lib", "types", "live.ts"), "utf8");
  const body =
    /export const LIVE_MESSAGE_TYPES = \{([\s\S]*?)\} as const/.exec(
      src,
    )?.[1] ?? "";
  const handled = new Map();
  for (const [, quoted, bare, list] of body.matchAll(
    /(?:"([^"]+)"|([\w$]+))\s*:\s*\[([^\]]*)\]/g,
  )) {
    handled.set(
      quoted ?? bare,
      [...list.matchAll(/"([^"]+)"/g)].map((m) => m[1]),
    );
  }
  if (handled.size === 0 || [...handled.values()].some((t) => !t.length)) {
    console.error(
      "FAIL: could not read LIVE_MESSAGE_TYPES from lib/types/live.ts. " +
        "Update readPocketLiveChannels.",
    );
    process.exit(1);
  }
  return handled;
}

/** PLAYER_CONNECT_VERSION from lib/types/player-connect.ts. */
function readPlayerConnectVersion() {
  const src = readFileSync(
    join(ROOT, "lib", "types", "player-connect.ts"),
    "utf8",
  );
  const version = /PLAYER_CONNECT_VERSION = (\d+);/.exec(src)?.[1];
  if (!version) {
    console.error(
      "FAIL: could not read PLAYER_CONNECT_VERSION from " +
        "lib/types/player-connect.ts. Update readPlayerConnectVersion.",
    );
    process.exit(1);
  }
  return Number(version);
}

/** A socket to Aurral that keeps every JSON message it receives. */
function openLiveSocket(token) {
  const url =
    `${BASE.replace(/^http/i, "ws")}/ws?token=` + encodeURIComponent(token);
  const socket = new WebSocket(url);
  const received = [];
  const listeners = new Set();
  let closeCode = null;
  const notify = () => {
    for (const listener of [...listeners]) listener();
  };
  socket.addEventListener("message", (event) => {
    try {
      received.push(JSON.parse(String(event.data)));
    } catch {
      return;
    }
    notify();
  });
  socket.addEventListener("close", (event) => {
    closeCode = event.code;
    notify();
  });

  return {
    get closeCode() {
      return closeCode;
    },
    get count() {
      return received.length;
    },
    send: (message) => socket.send(JSON.stringify(message)),
    close: () => socket.close(),
    typesOn: (channel) => [
      ...new Set(
        received.filter((m) => m.channel === channel).map((m) => m.type),
      ),
    ],
    /**
     * The first message from index `from` on that `matches`, or null once
     * `timeoutMs` passes or the socket closes.
     */
    next(matches, timeoutMs, from = 0) {
      return new Promise((resolve) => {
        let timer;
        const settle = (value) => {
          clearTimeout(timer);
          listeners.delete(check);
          resolve(value);
        };
        function check() {
          const found = received.slice(from).find(matches);
          if (found) settle(found);
          else if (closeCode !== null) settle(null);
        }
        timer = setTimeout(() => settle(null), timeoutMs);
        listeners.add(check);
        check();
      });
    },
  };
}

/**
 * Returns true on failure. Runs in both modes, with a session of its own: the
 * route probes sign theirs out.
 */
async function checkLiveChannels() {
  const handled = readPocketLiveChannels();
  if (typeof WebSocket === "undefined") {
    console.error("\nFAIL: this Node has no global WebSocket. Use Node 22+.");
    return true;
  }
  let live;
  try {
    const token = await login();
    live = openLiveSocket(token);
    return await probeLiveChannels(live, handled, token);
  } catch (error) {
    // The route failures still need reporting.
    console.error(`\nFAIL: the socket probe stopped: ${error.message}`);
    return true;
  } finally {
    live?.close();
  }
}

async function probeLiveChannels(live, handled, token) {
  const fail = (text) => {
    console.error(`\nFAIL: ${text}`);
    return true;
  };

  const first = await live.next(() => true, LIVE_TIMEOUT_MS);
  if (first?.type !== "connected") {
    const closed = live.closeCode === null ? "" : `, closed ${live.closeCode}`;
    return fail(
      first
        ? `/ws sent ${first.type} before \`connected\`.`
        : `/ws sent nothing within ${LIVE_TIMEOUT_MS / 1000}s${closed}.`,
    );
  }

  const channels = [...handled.keys()];
  let from = live.count;
  live.send({ type: "subscribe", channels });
  const subscribed = await live.next(
    (m) => m.type === "subscribed",
    LIVE_TIMEOUT_MS,
    from,
  );
  const unlisted = channels.filter(
    (channel) => !subscribed?.subscriptions?.includes(channel),
  );
  if (unlisted.length > 0) {
    return fail(
      `/ws did not confirm a subscription to ${unlisted.join(", ")}.`,
    );
  }

  let failed = false;
  const probed = [];
  for (const [key, probe] of LIVE_PROBES) {
    const [channel, type] = key.split(" ");
    if (!handled.get(channel)?.includes(type)) {
      failed = fail(
        `LIVE_PROBES has ${type} on ${channel}, which pocket no longer ` +
          "listens for. Remove the probe.",
      );
      continue;
    }
    const cue = probe.trigger
      ? `after ${probe.trigger}`
      : probe.send
        ? `after ${probe.send.type}`
        : "on subscribing";
    if (probe.send) {
      from = live.count;
      live.send(probe.send);
    }
    if (probe.trigger) {
      const [method, path] = probe.trigger.split(" ");
      from = live.count;
      const { status } = await request(method, `/api${path}`, token);
      if (status >= 300) {
        failed = fail(`${probe.trigger} answered ${status}.`);
        continue;
      }
    }
    const message = await live.next(
      (m) => m.channel === channel && m.type === type,
      probe.timeoutMs ?? LIVE_TIMEOUT_MS,
      from,
    );
    if (!message) {
      const sent = live.typesOn(channel);
      failed = fail(
        `Aurral sent no ${type} on ${channel} ${cue}` +
          (sent.length ? `; that channel sent ${sent.join(", ")}` : "") +
          ". Pocket listens for it (LIVE_MESSAGE_TYPES in lib/types/live.ts).",
      );
      continue;
    }
    const errors = probe.check?.(message) ?? [];
    for (const error of errors) {
      failed = fail(`${type} on ${channel}: ${error}.`);
    }
    if (errors.length === 0) probed.push({ channel, type, cue });
  }

  const unprobed = [...handled].flatMap(([channel, types]) =>
    types
      .filter((type) => !LIVE_PROBES.has(`${channel} ${type}`))
      .map((type) => ({ channel, type })),
  );
  console.log(`\nSocket channels: ${channels.join(", ")}`);
  for (const m of probed) {
    console.log(`  ok       ${m.channel.padEnd(14)} ${m.type} (${m.cue})`);
  }
  for (const m of unprobed) {
    console.log(`  unprobed ${m.channel.padEnd(14)} ${m.type}`);
  }
  const total = [...handled.values()].reduce((n, t) => n + t.length, 0);
  console.log(
    `${unprobed.length} of the ${total} socket messages pocket listens for ` +
      "are unprobed: a fresh container can't send them cheaply.",
  );
  return failed;
}

function writeBaseline(shapes) {
  const baseline = {
    aurralVersion: PINNED_VERSION,
    shapes: Object.fromEntries(
      [...shapes.entries()].sort(([a], [b]) => a.localeCompare(b)),
    ),
  };
  writeFileSync(BASELINE_PATH, `${JSON.stringify(baseline, null, 2)}\n`);
  console.log(
    `\nRecorded ${shapes.size} response shape(s) for Aurral ${PINNED_VERSION} ` +
      `into ${BASELINE_PATH}. Commit the diff — it is the reviewable record of ` +
      "what changed upstream.",
  );
}

/** Returns true on failure. */
function compareBaseline(shapes) {
  let baseline;
  try {
    baseline = JSON.parse(readFileSync(BASELINE_PATH, "utf8"));
  } catch {
    console.error(
      `\nFAIL: could not read ${BASELINE_PATH}. Record it against a fresh ` +
        `onboarded Aurral ${PINNED_VERSION} container with --record (see the ` +
        "header of this script).",
    );
    return true;
  }

  if (baseline.aurralVersion !== PINNED_VERSION) {
    console.error(
      `\nFAIL: the shape baseline was recorded against Aurral ` +
        `${baseline.aurralVersion} but .aurral-version pins ${PINNED_VERSION}. ` +
        "Regenerate with --record in the same PR as the version bump, so the " +
        "shape diff gets reviewed alongside it.",
    );
    return true;
  }

  let failed = false;
  const recorded = baseline.shapes ?? {};

  for (const [key, baseShape] of Object.entries(recorded)) {
    if (!shapes.has(key) && THIRD_PARTY_ROUTES.has(key)) {
      console.log(`  note: ${key} did not answer 200; its shape was skipped.`);
      continue;
    }
    if (!shapes.has(key)) {
      console.error(
        `\nFAIL: ${key} is in the shape baseline but no longer answers 200 ` +
          "with JSON. If the call site was removed, regenerate the baseline " +
          "with --record; otherwise the route regressed.",
      );
      failed = true;
      continue;
    }

    const diff = { missing: [], changed: [], added: [] };
    compareShapes(baseShape, shapes.get(key), "body", diff);

    if (diff.missing.length > 0 || diff.changed.length > 0) {
      console.error(`\nFAIL: response shape drifted for ${key}:`);
      for (const p of diff.missing) console.error(`  gone     ${p}`);
      for (const p of diff.changed) console.error(`  retyped  ${p}`);
      failed = true;
    }
    if (diff.added.length > 0) {
      console.log(`  note: new keys on ${key} (harmless; --record to adopt):`);
      for (const p of diff.added) console.log(`    ${p}`);
    }
  }

  for (const key of shapes.keys()) {
    if (!(key in recorded)) {
      console.error(
        `\nFAIL: ${key} answers 200 but has no shape baseline. Regenerate ` +
          "with --record so the new response is covered.",
      );
      failed = true;
    }
  }

  if (!failed) {
    console.log(
      `${Object.keys(recorded).length} response shape(s) match the ` +
        `Aurral ${PINNED_VERSION} baseline.`,
    );
  }
  return failed;
}

async function main() {
  let token = await login();
  // Before the probes: one of them signs this session out.
  const contractFailed = await checkContractVersion(token);
  const extracted = extractPocketRoutes();
  if (extracted.length === 0) {
    console.error("Extracted no routes from lib/api — the parser is broken.");
    process.exit(1);
  }

  // Defer anything that would end our session until every other route has been
  // probed with a live token.
  const routes = [
    ...extracted.filter((r) => !PROBE_LAST.has(r.raw)),
    ...extracted.filter((r) => PROBE_LAST.has(r.raw)),
  ];
  let reloginsLeft = MAX_RELOGINS;

  const missing = [];
  const moved = [];
  const ok = [];
  const known = [];
  // Allowlist entries that now pass — the drift was fixed and the entry should
  // be deleted, otherwise the list quietly grows into a place bugs hide.
  const stale = [];
  // Shapes of every GET response that answered 200 with JSON, keyed by
  // "<METHOD> <raw path>". Only these routes are shape-checkable: synthetic
  // path parameters make every parameterized route answer 404 on its merits.
  const shapes = new Map();

  for (const route of routes) {
    const query = REQUIRED_QUERY.get(`${route.method} ${route.raw}`);
    const path = `/api${concretize(route.raw)}${query ? `?${query}` : ""}`;
    let result;
    try {
      result = await request(route.method, path, token);
      // Safety net for anything else that invalidates the session: an
      // unexpected 401 is indistinguishable from "route exists", so re-auth and
      // retry once rather than silently recording a pass.
      if (
        result.status === 401 &&
        !PROBE_LAST.has(route.raw) &&
        reloginsLeft > 0
      ) {
        reloginsLeft--;
        token = await login();
        result = await request(route.method, path, token);
      }
    } catch (error) {
      console.error(`  ! ${route.method} ${path} — ${error.message}`);
      process.exitCode = 1;
      continue;
    }

    const isCatchAll =
      result.status === 404 && result.body?.error === CATCH_ALL;
    // A redirect means the route answers at a different path. It works today
    // only because the server kept a compatibility shim, which is exactly the
    // kind of thing that disappears in a major version.
    const isRedirect = result.status >= 300 && result.status < 400;

    // A 401 that survived re-auth means we are probing blind: every route
    // would look present. Fail loudly instead of reporting a meaningless pass.
    if (result.status === 401 && !PROBE_LAST.has(route.raw)) {
      console.error(
        `\nFAIL: ${route.method} ${path} answered 401 after re-authenticating. ` +
          "Every subsequent result would be unreliable.",
      );
      process.exit(1);
    }

    const key = `${route.method} ${route.raw}`;
    const knownReason = KNOWN_DRIFT.get(key);

    if (isCatchAll || isRedirect) {
      const entry = {
        ...route,
        path,
        status: result.status,
        to: result.location,
      };
      if (knownReason) known.push({ ...entry, reason: knownReason });
      else if (isCatchAll) missing.push(entry);
      else moved.push(entry);
    } else {
      if (knownReason) stale.push({ ...route, reason: knownReason });
      ok.push({ ...route, path, status: result.status });
      // Parameterized routes are excluded even when they answer 200: a body
      // produced for a synthetic ID describes a nonexistent record — usually
      // via an external lookup (Lidarr, MusicBrainz, cover art), whose
      // availability would make the recorded shape flap between runs.
      if (
        route.method === "GET" &&
        result.status === 200 &&
        result.body !== undefined &&
        !route.raw.includes("${")
      ) {
        shapes.set(key, shapeOf(result.body));
      }
    }
  }

  for (const r of ok) {
    const tag = CONTRACT_PATTERNS.has(routePattern(`${r.method} ${r.raw}`))
      ? "  contract"
      : "";
    console.log(
      `  ok       ${r.method.padEnd(6)} ${r.path} (${r.status})${tag}`,
    );
  }
  for (const r of moved) {
    console.log(
      `  MOVED    ${r.method.padEnd(6)} ${r.path} -> ${r.to} (${r.status})`,
    );
  }
  for (const r of missing) {
    console.log(`  MISSING  ${r.method.padEnd(6)} ${r.path}  [${r.file}]`);
  }
  for (const r of known) {
    console.log(`  known    ${r.method.padEnd(6)} ${r.path}  ${r.reason}`);
  }

  console.log(
    `\n${ok.length} ok, ${moved.length} moved, ${missing.length} missing, ${known.length} known, ${routes.length} checked against ${BASE}`,
  );

  const probed = new Set(routes.map((r) => `${r.method} ${r.raw}`));
  const patterns = new Set([...probed].map(routePattern));
  const covered = [...patterns].filter((p) => CONTRACT_PATTERNS.has(p));
  console.log(
    `${covered.length} of the ${patterns.size} routes pocket calls are in ` +
      `Aurral's app contract; the rest can change in any release.`,
  );

  const liveFailed = await checkLiveChannels();

  let failed = false;

  if (missing.length > 0) {
    console.error(
      `\nFAIL: ${missing.length} endpoint(s) pocket calls do not exist on this Aurral version.`,
    );
    failed = true;
  }
  if (moved.length > 0) {
    console.error(
      `\nFAIL: ${moved.length} endpoint(s) only answer via a redirect. Point pocket at the real path — a compatibility shim is not a contract.`,
    );
    failed = true;
  }
  if (stale.length > 0) {
    console.error(
      `\nFAIL: ${stale.length} KNOWN_DRIFT entr(ies) now pass and must be deleted from the allowlist:`,
    );
    for (const r of stale) {
      console.error(`  ${r.method} ${r.raw}  ${r.reason}`);
    }
    failed = true;
  }

  if (checkContractFields(shapes, probed)) failed = true;
  if (contractFailed) failed = true;
  if (liveFailed) failed = true;

  if (RECORD) {
    if (failed) {
      console.error(
        "\nNot recording a baseline from a failing run — fix the failures " +
          "above first.",
      );
      process.exit(1);
    }
    writeBaseline(shapes);
    return;
  }

  if (compareBaseline(shapes)) failed = true;

  if (failed) process.exit(1);

  if (known.length > 0) {
    console.log(
      `\nPASS with ${known.length} known drift item(s) still outstanding.`,
    );
  } else {
    console.log(
      "\nPASS: every endpoint pocket calls exists and every recorded " +
        "response shape matches the baseline.",
    );
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});

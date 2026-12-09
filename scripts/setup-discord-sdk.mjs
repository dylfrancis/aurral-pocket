#!/usr/bin/env node
// Places Discord's Social SDK in modules/discord: the iOS framework and the
// Android library.
//
// Discord ships it from the app's Downloads page in its developer portal, and
// its terms bar redistributing it, so it's git-ignored. This takes, in order:
//
//   1. a path argument:  npm run discord:sdk -- ~/Downloads/DiscordSocialSdk-1.11.24259.zip
//   2. DISCORD_SDK_FILE: a path
//   3. DISCORD_SDK_URL:  a private URL, with DISCORD_SDK_TOKEN for a private
//      host and DISCORD_SDK_SHA256 to check what arrives
//
// Either Discord's whole C++ zip, or a smaller zip holding only what a build
// needs: discord_partner_sdk.xcframework, discord_partner_sdk.aar, or both.
// Each EAS build installs only its own platform's. Without one, the app builds
// and leaves Discord out.

import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const MODULE = join(ROOT, "modules", "discord");

/**
 * Each platform's file, found by the path that marks it in either zip, and
 * where it goes. Discord's zip also holds debug builds and a Krisp plugin.
 */
const PARTS = {
  ios: {
    marker: "discord_partner_sdk.xcframework/Info.plist",
    root: (marker) => marker.slice(0, -"/Info.plist".length),
    target: join(MODULE, "ios", "discord_partner_sdk.xcframework"),
  },
  android: {
    marker: "discord_partner_sdk.aar",
    root: (marker) => marker,
    target: join(MODULE, "android", "libs", "discord_partner_sdk.aar"),
  },
};

const log = (msg) => console.log(`setup-discord-sdk: ${msg}`);

async function download(url) {
  log(`downloading from ${url.replace(/\?.*$/, "?…")}`);
  const token = process.env.DISCORD_SDK_TOKEN;
  // A GitHub release asset's API URL answers with the file only when asked
  // for octet-stream.
  const headers = token
    ? { Authorization: `Bearer ${token}`, Accept: "application/octet-stream" }
    : {};
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
  const dest = join(tmpdir(), "discord-social-sdk.zip");
  writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
  return dest;
}

function verify(path) {
  const expected = process.env.DISCORD_SDK_SHA256;
  if (!expected) return;
  const actual = createHash("sha256").update(readFileSync(path)).digest("hex");
  if (actual !== expected.toLowerCase()) {
    throw new Error(`sha256 mismatch: expected ${expected}, got ${actual}`);
  }
  log("sha256 verified");
}

function find(listing, marker) {
  return listing.find(
    (path) =>
      (path === marker || path.endsWith(`/${marker}`)) &&
      !path.split("/").includes("debug"),
  );
}

function extract(zip, platforms) {
  const listing = execFileSync("unzip", ["-Z1", zip], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  }).split("\n");
  const installed = [];
  for (const platform of platforms) {
    const part = PARTS[platform];
    const marker = find(listing, part.marker);
    if (!marker) continue;
    const root = part.root(marker);
    const work = mkdtempSync(join(tmpdir(), "discord-sdk-"));
    try {
      const pattern =
        root === marker && !root.endsWith("Info.plist") ? root : `${root}/*`;
      execFileSync("unzip", ["-q", zip, pattern, "-d", work], {
        stdio: "inherit",
      });
      rmSync(part.target, { recursive: true, force: true });
      mkdirSync(dirname(part.target), { recursive: true });
      renameSync(join(work, root), part.target);
      installed.push(platform);
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  }
  return installed;
}

async function main() {
  const fromArgument = process.argv[2];
  const easPlatform = process.env.EAS_BUILD_PLATFORM;
  const platforms = easPlatform ? [easPlatform] : Object.keys(PARTS);
  const missing = platforms.filter((p) => !existsSync(PARTS[p].target));
  if (!fromArgument && missing.length === 0) {
    log("the SDK is already in place");
    return;
  }
  const source =
    fromArgument || process.env.DISCORD_SDK_FILE || process.env.DISCORD_SDK_URL;
  if (!source) {
    log("no SDK given, so this build leaves Discord out");
    return;
  }
  const zip = /^https?:\/\//.test(source) ? await download(source) : source;
  verify(zip);
  const installed = extract(zip, fromArgument ? platforms : missing);
  if (installed.length === 0) {
    throw new Error(`no ${platforms.join(" or ")} SDK in ${zip}`);
  }
  log(`installed the ${installed.join(" and ")} SDK`);
}

main().catch((err) => {
  console.error(`setup-discord-sdk: ${err.message}`);
  process.exit(1);
});

#!/usr/bin/env node
// Turns a release-please release body (stdin) into the notes testers see in a
// store, which show Markdown as typed:
//
//   testflight  What to Test, at most 4,000 bytes (fastlane counts bytes)
//   play        Google Play's What's new, at most 500 characters
//
//   gh release view v0.19.0 --json body --jq .body | node scripts/release-notes.mjs play
//
// Notes over the limit lose whole bullets from the end and close with
// "And more."

import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";

const FITS = {
  testflight: (text) => Buffer.byteLength(text) <= 4000,
  play: (text) => [...text].length <= 500,
};

const fits = FITS[process.argv[2]];
if (!fits) {
  console.error(`usage: release-notes.mjs ${Object.keys(FITS).join("|")}`);
  process.exit(1);
}

const isBullet = (line) => line.startsWith("• ");

const text =
  readFileSync(0, "utf8")
    // The thanks to first-time contributors that closes the GitHub release.
    .replace(/(^|\n)### New Contributors\r?\n[\s\S]*$/, "")
    // A release edited on github.com comes back with CRLF line endings.
    .split(/\r?\n/)
    // "## [0.19.0](compare link) (date)": the stores already show the version.
    .filter((line) => !line.startsWith("## "))
    .map((line) =>
      line
        .replace(/ ?\(\[[^\]]+\]\([^)]+\)\)/g, "")
        // Author credits, which the GitHub release keeps as "(@dylfrancis)".
        .replace(/ \(@[\w-]+\)/g, "")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/^### (.+)$/, "$1")
        .replace(
          /^\* (\*\*[^*]+:\*\* )?(.)/,
          (_, _scope, first) => `• ${first.toUpperCase()}`,
        ),
    )
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim() || "Bug fixes and improvements.";

process.stdout.write(shorten(text));

function shorten(notes) {
  if (fits(notes)) return notes;

  const lines = notes.split("\n");
  while (lines.some(isBullet)) {
    lines.pop();
    // Leave no heading or blank line hanging after the last bullet kept.
    while (lines.length > 0 && !isBullet(lines.at(-1))) lines.pop();
    const shortened = `${lines.join("\n")}\n\nAnd more.`;
    if (lines.length > 0 && fits(shortened)) return shortened;
  }

  // Only reached when the first bullet alone is over the limit.
  const chars = [...notes];
  while (!fits(`${chars.join("")}…`)) chars.pop();
  return `${chars.join("")}…`;
}

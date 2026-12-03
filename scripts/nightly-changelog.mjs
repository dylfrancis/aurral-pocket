#!/usr/bin/env node
// Turns commit subjects (stdin, one per line, newest first as git log prints
// them) into the Markdown release-please writes for a release, so
// scripts/release-notes.mjs shapes nightly notes the same way. Only the types
// release-please lists make it in, oldest first; it prints nothing when none do.
//
//   git log --no-merges --format=%s nightly..HEAD | node scripts/nightly-changelog.mjs

import { readFileSync } from "node:fs";

const SECTIONS = {
  feat: "Features",
  fix: "Bug Fixes",
  perf: "Performance Improvements",
  revert: "Reverts",
};

const entries = Object.fromEntries(Object.keys(SECTIONS).map((t) => [t, []]));

for (const subject of readFileSync(0, "utf8").split(/\r?\n/).reverse()) {
  const match = /^(\w+)(?:\([^)]*\))?!?: (.+)$/.exec(subject.trim());
  if (!match || !Object.hasOwn(SECTIONS, match[1])) continue;
  // "(#547) (#552)": the issue and the pull request.
  entries[match[1]].push(match[2].replace(/( \(#\d+\))+$/, ""));
}

process.stdout.write(
  Object.entries(SECTIONS)
    .filter(([type]) => entries[type].length > 0)
    .map(
      ([type, title]) =>
        `### ${title}\n\n${entries[type].map((entry) => `* ${entry}`).join("\n")}`,
    )
    .join("\n\n"),
);

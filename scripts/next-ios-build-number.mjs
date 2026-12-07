#!/usr/bin/env node
// Prints the build number for the next iOS build of a version: one more than
// the highest on App Store Connect, or 1 for a version with no builds yet.
//
//   node scripts/next-ios-build-number.mjs 0.19.0
//
// Needs the App Store Connect API key; see app-store-connect.mjs.

import { APP_ID, request } from "./app-store-connect.mjs";

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version ?? "")) {
  console.error("usage: next-ios-build-number.mjs <version, such as 0.19.0>");
  process.exit(1);
}

try {
  // Expired builds count too: Apple never takes their numbers again.
  const { data } = await request("/builds", {
    params: {
      "filter[app]": APP_ID,
      "filter[preReleaseVersion.version]": version,
      "fields[builds]": "version",
      sort: "-uploadedDate",
      limit: "200",
    },
  });
  const numbers = data.map((build) => Number(build.attributes.version));
  console.log(Math.max(0, ...numbers) + 1);
} catch (error) {
  console.error(`next-ios-build-number: ${error.message}`);
  process.exit(1);
}

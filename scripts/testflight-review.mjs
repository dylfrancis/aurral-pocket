#!/usr/bin/env node
// Sends a build in an external TestFlight group to Beta App Review:
//
//   node scripts/testflight-review.mjs "Aurral Beta Nightly" 0.19.0 2   that build
//   node scripts/testflight-review.mjs "Aurral Beta Nightly"            the newest
//
// Apple reviews one build of a version at a time and refuses another while
// one is waiting or in review. A build that has to wait stays in its group as
// Ready to Submit, and the hourly TestFlight Review workflow sends the group's
// newest build once the review ahead of it ends. Later builds of a version
// Apple has approved usually pass within minutes.
//
// Needs the App Store Connect API key; see app-store-connect.mjs.

import { APP_ID, request } from "./app-store-connect.mjs";

const [groupName, version, buildNumber] = process.argv.slice(2);
if (!groupName || (version && !buildNumber)) {
  console.error(
    "usage: testflight-review.mjs <group> [<version> <build number>]",
  );
  process.exit(1);
}

async function findGroup() {
  const { data } = await request("/betaGroups", {
    params: {
      "filter[app]": APP_ID,
      "filter[name]": groupName,
      "fields[betaGroups]": "name,isInternalGroup",
    },
  });
  const group = data.find((g) => g.attributes.name === groupName);
  if (!group) throw new Error(`No TestFlight group is named "${groupName}"`);
  if (group.attributes.isInternalGroup) {
    throw new Error(
      `"${groupName}" is internal, and its builds need no review`,
    );
  }
  return group;
}

// The group's newest build, or build `number` of `version`, with its review
// state (undefined until it's submitted). Every version has a build 1, so a
// number means nothing without its version.
async function findBuild(groupId, version, number) {
  const { data, included = [] } = await request("/builds", {
    params: {
      "filter[app]": APP_ID,
      "filter[betaGroups]": groupId,
      "filter[expired]": "false",
      ...(version && {
        "filter[preReleaseVersion.version]": version,
        "filter[version]": number,
      }),
      include: "preReleaseVersion,betaAppReviewSubmission",
      sort: "-uploadedDate",
      limit: "1",
    },
  });
  const build = data[0];
  if (!build) return undefined;
  const related = (name) => {
    const ref = build.relationships[name]?.data;
    return ref && included.find((i) => i.type === ref.type && i.id === ref.id);
  };
  const buildVersion = related("preReleaseVersion").attributes.version;
  return {
    id: build.id,
    number: build.attributes.version,
    version: buildVersion,
    label: `${buildVersion} (${build.attributes.version})`,
    reviewState: related("betaAppReviewSubmission")?.attributes.betaReviewState,
  };
}

// A build of `version` that's waiting for or in Beta App Review, which keeps
// Apple from taking another build of that version.
async function findBuildInReview(version) {
  const { data } = await request("/builds", {
    params: {
      "filter[app]": APP_ID,
      "filter[preReleaseVersion.version]": version,
      "filter[betaAppReviewSubmission.betaReviewState]":
        "WAITING_FOR_REVIEW,IN_REVIEW",
      "filter[expired]": "false",
      "fields[builds]": "version",
      limit: "1",
    },
  });
  return data[0] && `${version} (${data[0].attributes.version})`;
}

function wait(build, blocking) {
  console.log(
    `::notice title=TestFlight review::${build.label} waits in ${groupName} as Ready to Submit while ${blocking} is in Beta App Review. The TestFlight Review workflow sends it when that review ends.`,
  );
}

async function main() {
  const group = await findGroup();
  const build = await findBuild(group.id, version, buildNumber);
  if (!build) {
    if (version) {
      throw new Error(`${version} (${buildNumber}) isn't in ${groupName}`);
    }
    console.log(`${groupName} has no builds.`);
    return;
  }
  if (build.reviewState) {
    console.log(`${build.label} in ${groupName}: ${build.reviewState}`);
    return;
  }

  const blocking = await findBuildInReview(build.version);
  if (blocking) return wait(build, blocking);

  try {
    const { data } = await request("/betaAppReviewSubmissions", {
      method: "POST",
      body: JSON.stringify({
        data: {
          type: "betaAppReviewSubmissions",
          relationships: { build: { data: { type: "builds", id: build.id } } },
        },
      }),
    });
    console.log(
      `Sent ${build.label} in ${groupName} to Beta App Review: ${data.attributes.betaReviewState}`,
    );
  } catch (error) {
    // A release and the hourly workflow can submit the same build together,
    // and another build's review can start between the check and the submit.
    const now = await findBuild(group.id, build.version, build.number);
    if (now?.reviewState) {
      console.log(`${build.label} in ${groupName}: ${now.reviewState}`);
      return;
    }
    const nowBlocking = await findBuildInReview(build.version);
    if (nowBlocking) return wait(build, nowBlocking);
    throw error;
  }
}

main().catch((error) => {
  console.error(`testflight-review: ${error.message}`);
  process.exit(1);
});

#!/usr/bin/env node
// Sends a build in an external TestFlight group to Beta App Review:
//
//   node scripts/testflight-review.mjs "Aurral Beta Nightly" 4501   that build
//   node scripts/testflight-review.mjs "Aurral Beta Nightly"        the newest
//
// Apple reviews one build of a version at a time and refuses another while
// one is waiting or in review. A build that has to wait stays in its group as
// Ready to Submit, and the hourly TestFlight Review workflow sends the group's
// newest build once the review ahead of it ends. Later builds of a version
// Apple has approved usually pass within minutes.
//
// Reads the App Store Connect API key from ASC_API_KEY_ID, ASC_API_ISSUER_ID
// and ASC_API_KEY_P8.

import { Buffer } from "node:buffer";
import crypto from "node:crypto";

const APP_ID = "6761888587";
const API = "https://api.appstoreconnect.apple.com/v1";

const [groupName, buildNumber] = process.argv.slice(2);
if (!groupName) {
  console.error("usage: testflight-review.mjs <group> [build number]");
  process.exit(1);
}

const keyId = process.env.ASC_API_KEY_ID;
const issuerId = process.env.ASC_API_ISSUER_ID;
const privateKey = process.env.ASC_API_KEY_P8;
if (!keyId || !issuerId || !privateKey) {
  console.error(
    "testflight-review: needs ASC_API_KEY_ID, ASC_API_ISSUER_ID and ASC_API_KEY_P8",
  );
  process.exit(1);
}

const base64url = (input) => Buffer.from(input).toString("base64url");

// Apple accepts tokens that live at most 20 minutes; a run takes seconds.
function mintToken() {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(
    JSON.stringify({ alg: "ES256", kid: keyId, typ: "JWT" }),
  );
  const payload = base64url(
    JSON.stringify({
      iss: issuerId,
      iat: now,
      exp: now + 600,
      aud: "appstoreconnect-v1",
    }),
  );
  const signature = crypto.sign("sha256", Buffer.from(`${header}.${payload}`), {
    key: crypto.createPrivateKey(privateKey),
    dsaEncoding: "ieee-p1363",
  });
  return `${header}.${payload}.${base64url(signature)}`;
}

const token = mintToken();

async function request(path, { params, ...init } = {}) {
  const query = params ? `?${new URLSearchParams(params)}` : "";
  const response = await fetch(`${API}${path}${query}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const reason =
      body?.errors?.map((e) => [e.title, e.detail].join(" - ")).join("; ") ??
      response.statusText;
    throw new Error(
      `${init.method ?? "GET"} ${path}: ${response.status} ${reason}`,
    );
  }
  return body;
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

// The group's newest build, or the build numbered `number`, with its version
// and review state (undefined until it's submitted).
async function findBuild(groupId, number) {
  const { data, included = [] } = await request("/builds", {
    params: {
      "filter[app]": APP_ID,
      "filter[betaGroups]": groupId,
      "filter[expired]": "false",
      ...(number && { "filter[version]": number }),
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
  const version = related("preReleaseVersion").attributes.version;
  return {
    id: build.id,
    number: build.attributes.version,
    version,
    label: `${version} (${build.attributes.version})`,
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
  const build = await findBuild(group.id, buildNumber);
  if (!build) {
    if (buildNumber) {
      throw new Error(`Build ${buildNumber} isn't in ${groupName}`);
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
    const now = await findBuild(group.id, build.number);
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

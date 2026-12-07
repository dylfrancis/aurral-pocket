// The App Store Connect API, for the TestFlight scripts. Reads the API key from
// ASC_API_KEY_ID, ASC_API_ISSUER_ID and ASC_API_KEY_P8.

import { Buffer } from "node:buffer";
import crypto from "node:crypto";

export const APP_ID = "6761888587";
const API = "https://api.appstoreconnect.apple.com/v1";

const keyId = process.env.ASC_API_KEY_ID;
const issuerId = process.env.ASC_API_ISSUER_ID;
const privateKey = process.env.ASC_API_KEY_P8;
if (!keyId || !issuerId || !privateKey) {
  console.error("Needs ASC_API_KEY_ID, ASC_API_ISSUER_ID and ASC_API_KEY_P8");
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

export async function request(path, { params, ...init } = {}) {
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

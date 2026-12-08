import { fetch } from "expo/fetch";
import { api } from "./client";
import type { LoginRequest, LoginResponse, MeResponse } from "@/lib/types/auth";

export function login(creds: LoginRequest) {
  return api.post<LoginResponse>("/auth/login", creds).then((r) => r.data);
}

export function getMe() {
  return api.get<MeResponse>("/auth/me").then((r) => r.data);
}

/**
 * Counts as a fresh sign-in for routes that want a recent one, without opening
 * a new session.
 */
export function reauth(currentPassword: string) {
  return api
    .post<{ success: boolean }>("/auth/reauth", { currentPassword })
    .then((r) => r.data);
}

export function logout() {
  return api.post("/auth/logout").then((r) => r.data);
}

/** Signs out on a server other than the one the API client talks to. */
export async function endSessionAt(
  serverUrl: string,
  token: string,
  customHeaders: Record<string, string>,
): Promise<void> {
  await fetch(`${serverUrl}/api/auth/logout`, {
    method: "POST",
    headers: { ...customHeaders, Authorization: `Bearer ${token}` },
  });
}

/**
 * Trades the code the auth browser brought back for a session. The verifier
 * stands in for the browser's cookie, which the app never sees.
 */
export function exchangeOidcCode(code: string, codeVerifier: string) {
  return api
    .post<unknown>("/auth/oidc/exchange", { code, code_verifier: codeVerifier })
    .then((r) => r.data);
}

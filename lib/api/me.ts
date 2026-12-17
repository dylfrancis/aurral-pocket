import { api } from "./client";
import type {
  ChangePasswordPayload,
  DiscoverLayoutEntry,
  DiscoverLayoutResponse,
  ListenHistorySettings,
  UpdateListenHistoryPayload,
} from "@/lib/types/me";
import type { ThemeDocument } from "@/lib/types/theme";

export async function getMyListeningHistory() {
  return api.get<ListenHistorySettings>("/users/me/listening-history");
}

export async function updateMyListeningHistory(
  payload: UpdateListenHistoryPayload,
) {
  return api.patch<ListenHistorySettings>(
    "/users/me/listening-history",
    payload,
  );
}

export async function changeMyPassword(payload: ChangePasswordPayload) {
  return api.post<{ success: boolean }>("/users/me/password", payload);
}

export async function getMyDiscoverLayout() {
  return api.get<DiscoverLayoutResponse>("/users/me/discover-layout");
}

export async function updateMyDiscoverLayout(layout: DiscoverLayoutEntry[]) {
  return api.patch<DiscoverLayoutResponse>("/users/me/discover-layout", {
    layout,
  });
}

/** Null while the account has no theme saved. */
export async function getMyTheme() {
  return api.get<{ theme: ThemeDocument | null }>("/users/me/theme");
}

export async function updateMyTheme(theme: ThemeDocument) {
  return api.put<{ theme: ThemeDocument }>("/users/me/theme", { theme });
}

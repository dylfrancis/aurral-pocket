import { api } from "./client";
import type {
  ChangePasswordPayload,
  DiscoverLayoutEntry,
  DiscoverLayoutResponse,
  ListenHistorySettings,
  UpdateListenHistoryPayload,
} from "@/lib/types/me";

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

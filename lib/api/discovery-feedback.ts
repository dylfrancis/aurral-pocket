import { api } from "./client";
import type {
  DiscoveryFeedbackEntry,
  DiscoveryFeedbackInput,
} from "@/lib/types/discovery-feedback";

type FeedbackListResponse = {
  feedback?: DiscoveryFeedbackEntry[];
};

/**
 * The list arrives wrapped as `{ feedback: [...] }` rather than a bare array,
 * so unwrap it here and keep every caller working with the entries.
 */
export async function getDiscoveryFeedback() {
  const list = await api.get<FeedbackListResponse>("/discover/feedback");
  const entries = list?.feedback;
  return Array.isArray(entries) ? entries : [];
}

type FeedbackMutationResponse = {
  success?: boolean;
  feedback?: DiscoveryFeedbackEntry;
  feedbackList?: DiscoveryFeedbackEntry[];
};

export async function addDiscoveryFeedback(input: DiscoveryFeedbackInput) {
  return api.post<FeedbackMutationResponse>("/discover/feedback", input);
}

export async function deleteDiscoveryFeedback(id: string) {
  return api.delete<FeedbackMutationResponse>(
    `/discover/feedback/${encodeURIComponent(id)}`,
  );
}

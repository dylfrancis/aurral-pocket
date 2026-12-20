/**
 * The outside accounts Aurral reads a user's listening history from. A user
 * can read from several at once, and all null means local history only.
 */
export type ListenHistorySettings = {
  /** ListenBrainz username. */
  listenbrainz: string | null;
  /** Koito base URL, normalized by the server. */
  koito: string | null;
};

/** Only the providers to change. Null clears one. */
export type UpdateListenHistoryPayload = Partial<ListenHistorySettings>;

export type ChangePasswordPayload = {
  currentPassword: string;
  newPassword: string;
};

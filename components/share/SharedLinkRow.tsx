import type { SharedLinkRowBuilder } from "./shared-link-row";

const noRow: SharedLinkRowBuilder = () => <></>;

/** Only the .ios and .android versions render: pocket ships no other platform. */
export function useSharedLinkRow(): SharedLinkRowBuilder {
  return noRow;
}

import { useEffect, useState } from "react";
import { FieldGroup, Host } from "@expo/ui";
import { EmptyState } from "@/components/library/EmptyState";
import { SettingsNote } from "@/components/settings/SettingsRows";
import { ScreenCenter } from "@/components/ui/ScreenCenter";
import {
  useSharedLinks,
  useStopSharedLink,
} from "@/hooks/share/use-share-links";
import { useDateTimeFormat } from "@/hooks/use-date-time-format";
import type { SharedLink } from "@/lib/api/share-links";
import { confirmDestructive } from "@/lib/feedback";
import {
  describeSharedLink,
  hasLiveFiles,
  stopWording,
  TUNNEL_NOTES,
} from "@/lib/share-links";
import { copyLinkUrl, shareLinkUrl } from "@/lib/system-share";
import { useSharedLinkRow } from "./SharedLinkRow";

const CLOCK_MS = 60_000;

const STOP_NOTE =
  "Stopping ends file access right away. A stopped playlist link stops working.";

/**
 * The account's file and playlist links. Aurral keeps no record of a
 * details-only link to a song, album or artist, so those never show here.
 */
export function SharedLinksScreen() {
  // Repaints the end dates when the server format changes.
  useDateTimeFormat();
  const links = useSharedLinks();
  const stop = useStopSharedLink();
  const row = useSharedLinkRow();
  // The list rereads only while the tunnel comes up, so the rows keep their
  // own time to say when files ran out.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => clearInterval(timer);
  }, []);

  if (links.isPending) return <ScreenCenter loading />;
  if (links.isError) {
    return (
      <ScreenCenter>
        <EmptyState
          icon="offline"
          message="Couldn't load your shared links."
          actionLabel="Try Again"
          onAction={() => void links.refetch()}
        />
      </ScreenCenter>
    );
  }

  const { links: items, tunnel } = links.data;
  if (items.length === 0) {
    return (
      <ScreenCenter>
        <EmptyState
          icon="sharedLinks"
          message="No shared links. Turn on Share My Files when you share music."
        />
      </ScreenCenter>
    );
  }

  const tunnelNote = hasLiveFiles(items, now) ? TUNNEL_NOTES[tunnel] : null;
  const stoppingId = stop.isPending ? stop.variables.id : null;

  const confirmStop = (link: SharedLink) => {
    const words = stopWording(link);
    confirmDestructive({
      title: words.title,
      message: words.message,
      confirm: words.confirm,
      onConfirm: () => stop.mutate(link),
    });
  };

  return (
    <Host style={{ flex: 1 }}>
      <FieldGroup>
        <FieldGroup.Section>
          {tunnelNote ? (
            <FieldGroup.SectionHeader>
              <SettingsNote tone="warning">{tunnelNote}</SettingsNote>
            </FieldGroup.SectionHeader>
          ) : null}
          {items.map((link) =>
            row({
              key: link.id,
              title: link.title,
              subtitle:
                stoppingId === link.id
                  ? "Stopping…"
                  : describeSharedLink(link, now),
              disabled: stoppingId === link.id,
              actions: [
                {
                  key: "share",
                  label: "Share Link…",
                  icon: "share",
                  onPress: () => void shareLinkUrl(link.url, link.title),
                },
                {
                  key: "copy",
                  label: "Copy Link",
                  icon: "copyLink",
                  onPress: () => void copyLinkUrl(link.url),
                },
                {
                  key: "stop",
                  label: stopWording(link).action,
                  icon: "stopSharing",
                  destructive: true,
                  onPress: () => confirmStop(link),
                },
              ],
            }),
          )}
          <FieldGroup.SectionFooter>
            <SettingsNote>{STOP_NOTE}</SettingsNote>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>
      </FieldGroup>
    </Host>
  );
}

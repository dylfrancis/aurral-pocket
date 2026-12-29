import { useState, type ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import {
  ActionsSheet,
  ActionsSheetHeader,
  HEADER_ART_SIZE,
} from "@/components/actions/ActionsSheet";
import { EditorialArtwork } from "@/components/discover/EditorialArtwork";
import { CollectionArtwork } from "@/components/flow/CollectionArtwork";
import { CoverArtImage } from "@/components/library/CoverArtImage";
import { SettingsSwitch } from "@/components/settings/SettingsSwitch";
import { AppIcon } from "@/components/ui/AppIcon";
import { useTargetSheet } from "@/components/ui/AppSheet";
import { MenuPicker } from "@/components/ui/MenuPicker";
import { Text } from "@/components/ui/Text";
import { ThemedHost } from "@/components/ui/ThemedHost";
import type { IconKey } from "@/constants/icons";
import { Fonts, Radius } from "@/constants/theme";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import {
  useCreateShareLink,
  useHasUserAccount,
  useShareAvailability,
} from "@/hooks/share/use-share-links";
import { useColors } from "@/hooks/use-colors";
import type { ShareExpiry } from "@/lib/api/share-links";
import { errorMessage } from "@/lib/feedback";
import {
  DEFAULT_EXPIRY,
  EXPIRY_OPTIONS,
  fileSharing,
  type ShareArt,
  type ShareTarget,
} from "@/lib/share-links";
import { copyLinkUrl, shareLinkUrl } from "@/lib/system-share";

type Handoff = "copy" | "share";

/**
 * Makes the link, then copies it or hands it to the system share sheet, which
 * takes this sheet's place as in other apps. Mounted while it has a target.
 */
export function ShareSheet({
  target,
  onClose,
}: {
  target: ShareTarget | null;
  onClose: () => void;
}) {
  return target ? (
    <ShareSheetContent target={target} onClose={onClose} />
  ) : null;
}

function ShareSheetContent({
  target,
  onClose,
}: {
  target: ShareTarget;
  onClose: () => void;
}) {
  const { sheet } = useTargetSheet(target, onClose);
  const colors = useColors();
  const hasAccount = useHasUserAccount();
  const mayShareFiles = useHasPermission()("shareFiles");
  // As on the web, an account Aurral won't let share files doesn't see the
  // option. Without a user account it shows, saying how to get one.
  const showsFiles = !hasAccount || mayShareFiles;
  const { kind } = target.refs;
  const availability = useShareAvailability(
    hasAccount && mayShareFiles ? target.refs : null,
  );
  const [shareFiles, setShareFiles] = useState(false);
  const [allowDownload, setAllowDownload] = useState(false);
  const [expiresIn, setExpiresIn] = useState<ShareExpiry>(DEFAULT_EXPIRY);
  const [handoff, setHandoff] = useState<Handoff | null>(null);
  const create = useCreateShareLink();

  const files = availability.data ? fileSharing(kind, availability.data) : null;
  const canShareFiles = hasAccount && files?.canShareFiles === true;
  const withFiles = shareFiles && canShareFiles;

  // Hands the link on once this sheet has gone: iOS opens no system sheet
  // over one still closing. It still does if the sheet was swiped away
  // meanwhile, since Aurral has already made the link.
  const makeLink = (next: Handoff) => {
    setHandoff(next);
    void create
      .mutateAsync({
        target,
        hasAccount,
        shareFiles: withFiles,
        allowDownload: withFiles && allowDownload,
        expiresIn,
      })
      .then(
        (link) =>
          sheet.close(() =>
            next === "share"
              ? void shareLinkUrl(link.url, target.name)
              : void copyLinkUrl(link.url),
          ),
        () => {
          // The sheet says why.
        },
      );
  };
  const busy = create.isPending;

  return (
    <ActionsSheet sheet={sheet}>
      <ActionsSheetHeader
        art={<ShareArtwork art={target.art} />}
        title={target.name}
        subtitle={target.caption}
      />
      {showsFiles ? (
        <>
          <OptionRow label="Share My Files" hosted>
            <SettingsSwitch
              value={withFiles}
              disabled={!canShareFiles || busy}
              accessibilityLabel="Share My Files"
              onChange={setShareFiles}
            />
          </OptionRow>
          {!hasAccount ? (
            <Hint>Sign in with a user account to share files.</Hint>
          ) : availability.isError ? (
            <View style={styles.retry}>
              <Hint tone="warning">{"Couldn't check your Library."}</Hint>
              <Pressable
                accessibilityRole="button"
                onPress={() => void availability.refetch()}
                hitSlop={8}
              >
                <Text
                  variant="caption"
                  style={[styles.retryLabel, { color: colors.brand }]}
                >
                  Try Again
                </Text>
              </Pressable>
            </View>
          ) : (
            <Hint>{files?.hint ?? "Checking your Library…"}</Hint>
          )}
        </>
      ) : null}
      {withFiles ? (
        <>
          <OptionRow label="Allow Downloads" hosted>
            <SettingsSwitch
              value={allowDownload}
              disabled={busy}
              accessibilityLabel="Allow Downloads"
              onChange={setAllowDownload}
            />
          </OptionRow>
          <Hint>
            {kind === "track"
              ? "Anyone with the link can download the original file."
              : "Anyone with the link can download the original files."}
          </Hint>
          <OptionRow label="Expires">
            <MenuPicker
              accessibilityLabel="Expires"
              value={expiresIn}
              options={EXPIRY_OPTIONS}
              onChange={setExpiresIn}
            />
          </OptionRow>
          <Hint>Stop sharing any time in Settings › Shared Links.</Hint>
        </>
      ) : null}
      {kind === "playlist" ? (
        <Hint>
          Playlist links update daily, so people who add them stay in sync.
        </Hint>
      ) : null}
      {create.isError ? (
        <Hint tone="error">
          {errorMessage(create.error) ?? "Couldn't create the link. Try again."}
        </Hint>
      ) : null}
      <View style={styles.buttons}>
        <PairButton
          label="Copy Link"
          icon="copyLink"
          disabled={busy}
          loading={busy && handoff === "copy"}
          onPress={() => makeLink("copy")}
        />
        <PairButton
          label="Share…"
          icon="share"
          primary
          disabled={busy}
          loading={busy && handoff === "share"}
          onPress={() => makeLink("share")}
        />
      </View>
    </ActionsSheet>
  );
}

function ShareArtwork({ art }: { art: ShareArt }) {
  switch (art.type) {
    case "playlist":
      return (
        <CollectionArtwork
          collection={{
            id: art.id,
            name: art.name,
            artworkRevision: art.artworkRevision,
            trackCount: art.trackCount,
          }}
          kind="playlist"
          size={HEADER_ART_SIZE}
          radius={6}
        />
      );
    case "editorial":
      return (
        <EditorialArtwork
          name={art.name}
          coverUrl={art.coverUrl ?? null}
          size={HEADER_ART_SIZE}
          radius={6}
        />
      );
    default:
      return (
        <CoverArtImage
          type={art.type}
          mbid={art.mbid ?? ""}
          coverUrl={art.coverUrl}
          size={HEADER_ART_SIZE}
          borderRadius={art.type === "album" ? 6 : undefined}
        />
      );
  }
}

/** A switch needs a Host of its own; a menu picker brings one. */
function OptionRow({
  label,
  hosted,
  children,
}: {
  label: string;
  hosted?: boolean;
  children: ReactNode;
}) {
  return (
    <View style={styles.row}>
      <Text variant="body" style={styles.rowLabel}>
        {label}
      </Text>
      {hosted ? <ThemedHost matchContents>{children}</ThemedHost> : children}
    </View>
  );
}

function Hint({
  children,
  tone,
}: {
  children: string;
  tone?: "warning" | "error";
}) {
  const colors = useColors();
  const color =
    tone === "error"
      ? colors.error
      : tone === "warning"
        ? colors.warning
        : colors.subtle;
  return (
    <Text variant="caption" style={[styles.hint, { color }]}>
      {children}
    </Text>
  );
}

function PairButton({
  label,
  icon,
  primary,
  disabled,
  loading,
  onPress,
}: {
  label: string;
  icon: IconKey;
  primary?: boolean;
  disabled?: boolean;
  loading?: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const color = primary ? colors.buttonPrimaryText : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.pairButton,
        {
          backgroundColor: primary ? colors.brand : colors.separator,
          opacity: disabled && !loading ? 0.5 : pressed ? 0.7 : 1,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={color} />
      ) : (
        <AppIcon name={icon} size={18} color={color} />
      )}
      <Text variant="body" style={[styles.pairLabel, { color }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    minHeight: 48,
  },
  rowLabel: {
    ...Fonts.medium,
    flexShrink: 1,
  },
  hint: {
    paddingBottom: 8,
  },
  retry: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 6,
  },
  retryLabel: {
    ...Fonts.semiBold,
  },
  buttons: {
    flexDirection: "row",
    gap: 12,
    paddingTop: 12,
  },
  pairButton: {
    flex: 1,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    justifyContent: "center",
    height: 44,
    borderRadius: Radius.round,
    borderCurve: "continuous",
  },
  pairLabel: {
    ...Fonts.semiBold,
  },
});

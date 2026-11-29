import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import * as Burnt from "burnt";
import * as ImagePicker from "expo-image-picker";
import ShuffleIcon from "@expo/material-symbols/shuffle.xml";
import PersonIcon from "@expo/material-symbols/person.xml";
import TextFieldsIcon from "@expo/material-symbols/text_fields.xml";
import ImageIcon from "@expo/material-symbols/image.xml";
import DeleteIcon from "@expo/material-symbols/delete.xml";
import { Text } from "@/components/ui/Text";
import type { RowMenuAction } from "@/components/ui/row-menu";
import { CollectionArtwork } from "@/components/flow/CollectionArtwork";
import { CoverMenu } from "@/components/flow/CoverMenu";
import { useAuth } from "@/contexts/auth-context";
import { Fonts } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";
import {
  getPlaylistCoverPreviewSource,
  shufflePlaylistCover,
} from "@/lib/api/flow";
import type {
  PlaylistCoverDraft as CoverDraft,
  PlaylistCoverPick,
  PlaylistCoverStyle,
  SharedPlaylist,
} from "@/lib/types/flow";

const COVER_SIZE = 128;
/** The server refuses a larger upload. */
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

type Props = {
  playlist: SharedPlaylist;
  /** The name as typed, so a generated cover previews with it. */
  title: string;
  draft: CoverDraft | null;
  /** What the generated cover uses now, if it is one. */
  savedPick: PlaylistCoverPick | null;
  onDraft: (draft: CoverDraft) => void;
  disabled?: boolean;
};

/**
 * The cover, with an Edit Cover menu holding the web's tools for it. Nothing
 * is saved until the form is.
 */
export function PlaylistCoverEditor({
  playlist,
  title,
  draft,
  savedPick,
  onDraft,
  disabled = false,
}: Props) {
  const colors = useColors();
  const { token } = useAuth();
  const [shuffling, setShuffling] = useState(false);
  const busy = disabled || shuffling;
  const generated =
    draft?.kind === "generated" ? draft.pick : draft ? null : savedPick;

  const shuffle = async (style: PlaylistCoverStyle) => {
    setShuffling(true);
    try {
      const pick = await shufflePlaylistCover(playlist.id, style, generated);
      if (!pick) return;
      onDraft({ kind: "generated", pick });
      if (style === "artist" && !pick.artistKey) {
        Burnt.toast({
          title: "No artist photo available. Using a simple cover.",
          preset: "none",
        });
      }
    } catch (err) {
      Burnt.toast({
        title: "Couldn't shuffle the cover",
        message: (err as Error)?.message,
        preset: "error",
      });
    } finally {
      setShuffling(false);
    }
  };

  const toggleStyle = () => {
    if (generated?.style === "artist") {
      onDraft({ kind: "generated", pick: { ...generated, style: "simple" } });
    } else if (generated?.artistKey) {
      onDraft({ kind: "generated", pick: { ...generated, style: "artist" } });
    } else {
      void shuffle(generated ? "artist" : "simple");
    }
  };

  const upload = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    const asset = result.canceled ? null : result.assets[0];
    if (!asset) return;
    if (asset.fileSize != null && asset.fileSize > MAX_UPLOAD_BYTES) {
      Burnt.toast({
        title: "That photo is over 8 MB",
        message: "Pick a smaller one.",
        preset: "error",
      });
      return;
    }
    onDraft({
      kind: "upload",
      uri: asset.uri,
      mimeType: asset.mimeType ?? "image/jpeg",
    });
  };

  const renamed = title !== playlist.name;
  const cover = (() => {
    if (draft?.kind === "upload") {
      return <Image source={{ uri: draft.uri }} style={styles.cover} />;
    }
    if (draft?.kind === "removed") {
      return (
        <View
          style={[
            styles.cover,
            styles.blank,
            { backgroundColor: colors.brandMuted },
          ]}
        >
          <Text
            style={[styles.initial, { color: colors.brandStrong }]}
            accessibilityLabel="No cover"
          >
            {(title.trim() || "?").charAt(0).toUpperCase()}
          </Text>
        </View>
      );
    }
    if (generated && (draft || renamed)) {
      return (
        <Image
          source={getPlaylistCoverPreviewSource(
            playlist.id,
            title.trim(),
            generated,
            token,
          )}
          style={styles.cover}
          accessibilityLabel="Cover preview"
        />
      );
    }
    return (
      <CollectionArtwork
        collection={playlist}
        kind="playlist"
        size={COVER_SIZE}
        radius={12}
      />
    );
  })();

  const actions: RowMenuAction[] = [
    {
      key: "shuffle",
      label: "Shuffle Design",
      systemImage: "shuffle",
      icon: ShuffleIcon,
      onPress: () => void shuffle(generated?.style ?? "artist"),
    },
    generated?.style === "simple"
      ? {
          key: "style",
          label: "Use Artist Photo",
          systemImage: "person.crop.square",
          icon: PersonIcon,
          onPress: toggleStyle,
        }
      : {
          key: "style",
          label: "Use Plain Design",
          systemImage: "textformat",
          icon: TextFieldsIcon,
          onPress: toggleStyle,
        },
    {
      key: "photo",
      label: "Choose Photo…",
      systemImage: "photo.on.rectangle",
      icon: ImageIcon,
      onPress: () => void upload(),
    },
    {
      key: "remove",
      label: "Remove Cover",
      systemImage: "trash",
      icon: DeleteIcon,
      destructive: true,
      separatorBefore: true,
      disabled: draft?.kind === "removed",
      onPress: () => onDraft({ kind: "removed" }),
    },
  ];

  return (
    <View style={styles.editor}>
      <CoverMenu
        size={COVER_SIZE}
        label="Edit Cover"
        actions={actions}
        disabled={busy}
      />
      {/* Over the menu's empty square, letting touches through, so a tap on
          the art opens the menu too. */}
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.art, { opacity: shuffling ? 0.5 : 1 }]}
      >
        {cover}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  editor: {
    alignItems: "center",
  },
  art: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    alignItems: "center",
  },
  cover: {
    width: COVER_SIZE,
    height: COVER_SIZE,
    borderRadius: 12,
  },
  blank: {
    alignItems: "center",
    justifyContent: "center",
  },
  initial: {
    fontSize: 48,
    lineHeight: 56,
    ...Fonts.semiBold,
  },
});

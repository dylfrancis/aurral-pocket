import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import {
  AppSheet,
  AppSheetScrollView,
  useSheet,
} from "@/components/ui/AppSheet";
import { inputBaseStyle, inputThemedStyle } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { Fonts } from "@/constants/theme";
import {
  useEditPlaylistMembers,
  usePlaylistPeople,
} from "@/hooks/flow/use-playlist-settings";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useColors } from "@/hooks/use-colors";
import type { SharedPlaylist } from "@/lib/types/flow";

type Props = {
  playlist: SharedPlaylist;
  onDismiss: () => void;
};

/**
 * The owner's list of who else can change the songs, with people on this
 * server to add. Mounts only while open.
 */
export function PlaylistCollaboratorsSheet({ playlist, onDismiss }: Props) {
  const colors = useColors();
  const colorScheme = useColorScheme();
  const sheet = useSheet({ presented: true, onClosed: onDismiss });
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const people = usePlaylistPeople(playlist.id);
  const edit = useEditPlaylistMembers();
  const busy = edit.isPending;
  const typed = query.trim().replace(/^@/, "").toLowerCase();
  const suggestions = (people.data ?? []).filter(
    (person) =>
      person.username.toLowerCase().startsWith(typed) ||
      !!person.handle?.toLowerCase().startsWith(typed),
  );

  const run = (change: { add: string } | { remove: number }) => {
    setError(null);
    edit.mutate(
      { playlistId: playlist.id, ...change },
      {
        onSuccess: () => {
          if ("add" in change) setQuery("");
        },
        onError: (err) =>
          setError(err.message || "Couldn't update collaborators"),
      },
    );
  };

  const members = [
    ...(playlist.ownerUserId != null && playlist.ownerUsername
      ? [
          {
            id: playlist.ownerUserId,
            username: playlist.ownerUsername,
            handle: null,
            owner: true,
          },
        ]
      : []),
    ...(playlist.members ?? []).map((member) => ({ ...member, owner: false })),
  ];

  const problem =
    error ??
    (people.error
      ? people.error.message || "Couldn't load people on this server"
      : null);

  return (
    <AppSheet sheet={sheet} background="card">
      <View style={styles.header}>
        <Text variant="title" style={styles.title}>
          Collaborators
        </Text>
        <Text
          variant="caption"
          numberOfLines={1}
          style={[styles.subtitle, { color: colors.subtle }]}
        >
          {playlist.name}
        </Text>
        <TextInput
          style={[inputBaseStyle, inputThemedStyle(colorScheme)]}
          placeholder="Find people on this server"
          placeholderTextColor={colors.placeholder}
          value={query}
          onChangeText={(next) => {
            setQuery(next);
            setError(null);
          }}
          onSubmitEditing={() => {
            if (typed && suggestions[0]) run({ add: suggestions[0].username });
          }}
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="while-editing"
          returnKeyType="done"
          accessibilityLabel="Find people on this server"
        />
      </View>
      <AppSheetScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {people.isPending ? (
          <ActivityIndicator style={styles.loading} />
        ) : suggestions.length > 0 ? (
          suggestions.map((person) => (
            <PersonRow
              key={person.id}
              username={person.username}
              handle={person.handle}
              action="Add"
              disabled={busy}
              onPress={() => run({ add: person.username })}
            />
          ))
        ) : typed && people.isSuccess ? (
          <Note>{`No one here matches ${query.trim()}.`}</Note>
        ) : people.data?.length === 0 ? (
          <Note>No one else here can be added.</Note>
        ) : null}

        {problem ? (
          <Text
            variant="caption"
            accessibilityRole="alert"
            style={[styles.note, { color: colors.error }]}
          >
            {problem}
          </Text>
        ) : (
          <Note>They can add, remove and reorder songs.</Note>
        )}

        <View style={[styles.members, { borderTopColor: colors.separator }]}>
          {members.map((member) => (
            <PersonRow
              key={member.id}
              username={member.username}
              handle={member.handle}
              note={member.owner ? "Owner" : undefined}
              action={member.owner ? undefined : "Remove"}
              disabled={busy}
              onPress={() => run({ remove: member.id })}
            />
          ))}
        </View>
      </AppSheetScrollView>
    </AppSheet>
  );
}

function Note({ children }: { children: string }) {
  const colors = useColors();
  return (
    <Text variant="caption" style={[styles.note, { color: colors.subtle }]}>
      {children}
    </Text>
  );
}

function PersonRow({
  username,
  handle,
  note,
  action,
  disabled,
  onPress,
}: {
  username: string;
  handle: string | null;
  note?: string;
  action?: "Add" | "Remove";
  disabled: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <View style={[styles.row, { borderBottomColor: colors.separator }]}>
      <View style={styles.rowBody}>
        <Text variant="body" numberOfLines={1} style={{ ...Fonts.medium }}>
          {username}
        </Text>
        {handle ? (
          <Text variant="caption" numberOfLines={1}>
            {`@${handle}`}
          </Text>
        ) : null}
      </View>
      {note ? (
        <Text variant="caption" style={{ color: colors.subtle }}>
          {note}
        </Text>
      ) : null}
      {action ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${action} ${username}`}
          disabled={disabled}
          onPress={onPress}
          hitSlop={8}
          style={({ pressed }) => ({
            opacity: disabled ? 0.4 : pressed ? 0.6 : 1,
          })}
        >
          <Text
            variant="body"
            style={{
              color: action === "Remove" ? colors.error : colors.brand,
              ...Fonts.medium,
            }}
          >
            {action}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 8,
  },
  title: {
    fontSize: 20,
    marginBottom: 4,
    ...Fonts.semiBold,
  },
  subtitle: {
    marginBottom: 12,
  },
  content: {
    paddingHorizontal: 24,
    paddingBottom: 24,
  },
  loading: {
    paddingVertical: 16,
  },
  note: {
    paddingVertical: 8,
  },
  members: {
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 8,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowBody: {
    flex: 1,
    gap: 2,
  },
});

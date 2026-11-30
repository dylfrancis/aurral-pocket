import { useState, type ReactElement } from "react";
import { Alert } from "react-native";
import { Stack, useRouter } from "expo-router";
import * as Burnt from "burnt";
import { PlaylistCollaboratorsSheet } from "@/components/flow/PlaylistCollaboratorsSheet";
import { checkableMenuItem } from "@/components/ui/MenuOptions";
import { nativeIcon } from "@/constants/icons";
import { useAuth } from "@/contexts/auth-context";
import {
  useEditPlaylistMembers,
  usePublicPlaylists,
  useSetPlaylistOption,
  useSetPlaylistPublic,
  useSetPlaylistSync,
} from "@/hooks/flow/use-playlist-settings";
import { ApiError } from "@/lib/api/client";
import { canManagePlaylist } from "@/lib/playlists";
import type { SharedPlaylist } from "@/lib/types/flow";

/** The web's sync choices. 0 turns syncing off. */
const SYNC_INTERVALS = [
  { hours: 0, label: "None" },
  { hours: 6, label: "Every 6 Hours" },
  { hours: 12, label: "Every 12 Hours" },
  { hours: 24, label: "Every 24 Hours" },
  { hours: 72, label: "Every 3 Days" },
] as const;

/** Imports Aurral can sync, by provider, as the web names them. */
const PROVIDER_LABELS: Record<string, string> = {
  "spotify-playlist": "Spotify",
  "listenbrainz-playlist": "ListenBrainz",
  "listenbrainz-createdfor": "ListenBrainz",
  "lastfm-station": "Last.fm",
  "youtube-music-playlist": "YouTube Music",
  "deezer-playlist": "Deezer",
  "aurral-share": "Aurral share",
  "aurral-community": "aurral.org",
  "aurral-discovery": "Aurral",
  "aurral-mix": "Aurral",
};

/** Who a sync comes from, or null for a playlist that can't sync. */
function syncProviderOf(playlist: SharedPlaylist): string | null {
  const provider = playlist.importSource?.provider;
  if (!provider) return null;
  if (provider.startsWith("plugin:")) return playlist.sourceName || "a plugin";
  return PROVIDER_LABELS[provider] ?? null;
}

/**
 * The playlist page's ⋯ items beyond Delete: the owner's settings, or Leave
 * Playlist for a collaborator. `sheets` mounts what the items open.
 */
export function usePlaylistSettingsMenu(playlist: SharedPlaylist): {
  items: ReactElement[];
  /** Leave Playlist, for a collaborator, in Delete's place. */
  leave: ReactElement | null;
  sheets: ReactElement | null;
} {
  const router = useRouter();
  const { user } = useAuth();
  const canManage = canManagePlaylist(user, playlist);
  const isOwner = user != null && playlist.ownerUserId === user.id;
  const isMember =
    user != null && !!playlist.members?.some((member) => member.id === user.id);
  const [showMembers, setShowMembers] = useState(false);
  const setOption = useSetPlaylistOption();
  const setSync = useSetPlaylistSync();
  const setPublic = useSetPlaylistPublic();
  const editMembers = useEditPlaylistMembers();
  const publicPlaylists = usePublicPlaylists(isOwner).data;
  const isPublic = !!publicPlaylists?.playlistIds.includes(playlist.id);
  const syncProvider = syncProviderOf(playlist);
  // A playlist with collaborators can't sync.
  const canSync = syncProvider !== null && !playlist.members?.length;
  const syncHours = playlist.importSource?.syncEnabled
    ? playlist.importSource.syncIntervalHours
    : 0;
  const keepRemoved = playlist.importSource?.keepRemovedTracks !== false;

  const publish = () =>
    setPublic.mutate(
      { playlistId: playlist.id, isPublic: true },
      {
        onSuccess: () =>
          Burnt.toast({ title: `${playlist.name} is public.`, preset: "done" }),
        onError: (err) => {
          const rename = err instanceof ApiError && err.status === 422;
          Alert.alert(
            "Couldn't make it public",
            err.message || "Couldn't reach aurral.org. Try again.",
            rename
              ? [
                  { text: "Cancel", style: "cancel" },
                  {
                    text: "Edit Playlist",
                    onPress: () =>
                      router.push({
                        pathname: "/(app)/(tabs)/(library)/playlist-edit",
                        params: { id: playlist.id },
                      }),
                  },
                ]
              : undefined,
          );
        },
      },
    );

  const togglePublic = () => {
    if (isPublic) {
      setPublic.mutate(
        { playlistId: playlist.id, isPublic: false },
        {
          onSuccess: () =>
            Burnt.toast({
              title: `${playlist.name} is private.`,
              preset: "done",
            }),
          onError: (err) =>
            Burnt.toast({
              title: "Couldn't make it private",
              message: err.message || "Couldn't reach aurral.org.",
              preset: "error",
            }),
        },
      );
      return;
    }
    if (!publicPlaylists?.handle) {
      Alert.alert(
        "Link aurral.org first",
        "Public playlists show your aurral.org handle. Link an account in Profile on Aurral's web app, then try again.",
      );
      return;
    }
    Alert.alert(
      `Make ${playlist.name} public?`,
      `Anyone using Aurral can find it on Discover and add it. It shows as @${publicPlaylists.handle}, with its title and tracks. No files are shared.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Make Public", onPress: publish },
      ],
    );
  };

  const confirmLeave = () => {
    const owner = playlist.ownerUsername || "The owner";
    Alert.alert(`Leave ${playlist.name}?`, `${owner} can add you back.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Leave",
        style: "destructive",
        // Leaves the page first: the refetch drops the playlist from the
        // status and would unmount it.
        onPress: () => {
          if (!user) return;
          router.back();
          editMembers.mutate(
            { playlistId: playlist.id, remove: user.id },
            {
              onError: (err) =>
                Burnt.toast({
                  title: "Couldn't leave the playlist",
                  message: err.message,
                  preset: "error",
                }),
            },
          );
        },
      },
    ]);
  };

  // Plain elements, not components, so the Menu sees them as its actions.
  const items = canManage
    ? [
        <Stack.Toolbar.Menu key="people" inline>
          <Stack.Toolbar.MenuAction
            icon={nativeIcon("collaborators")}
            onPress={() => setShowMembers(true)}
          >
            Collaborators…
          </Stack.Toolbar.MenuAction>
          {isOwner &&
          publicPlaylists &&
          (publicPlaylists.available || isPublic) ? (
            <Stack.Toolbar.MenuAction
              {...checkableMenuItem(isPublic, nativeIcon("public"))}
              disabled={setPublic.isPending}
              onPress={togglePublic}
            >
              Public
            </Stack.Toolbar.MenuAction>
          ) : null}
        </Stack.Toolbar.Menu>,
        <Stack.Toolbar.Menu key="options" inline>
          {canSync ? (
            <Stack.Toolbar.Menu
              title="Auto-sync"
              icon={nativeIcon("keepUpdated")}
            >
              {SYNC_INTERVALS.map((option) => (
                <Stack.Toolbar.MenuAction
                  key={option.hours}
                  {...checkableMenuItem(syncHours === option.hours)}
                  onPress={() =>
                    setSync.mutate({
                      playlistId: playlist.id,
                      change: {
                        syncIntervalHours: option.hours,
                        syncEnabled: option.hours > 0,
                      },
                    })
                  }
                >
                  {option.label}
                </Stack.Toolbar.MenuAction>
              ))}
            </Stack.Toolbar.Menu>
          ) : null}
          {canSync ? (
            <Stack.Toolbar.MenuAction
              {...checkableMenuItem(keepRemoved, nativeIcon("keepRemoved"))}
              onPress={() =>
                setSync.mutate({
                  playlistId: playlist.id,
                  change: { keepRemovedTracks: !keepRemoved },
                })
              }
            >
              {`Keep Songs ${syncProvider} Removes`}
            </Stack.Toolbar.MenuAction>
          ) : null}
          <Stack.Toolbar.MenuAction
            {...checkableMenuItem(
              playlist.recordHistory !== false,
              nativeIcon("song"),
            )}
            onPress={() =>
              setOption.mutate({
                playlistId: playlist.id,
                option: "recordHistory",
                enabled: playlist.recordHistory === false,
              })
            }
          >
            Scrobble Songs
          </Stack.Toolbar.MenuAction>
          <Stack.Toolbar.MenuAction
            {...checkableMenuItem(
              playlist.showTrackAvailability === true,
              nativeIcon("monitored"),
            )}
            onPress={() =>
              setOption.mutate({
                playlistId: playlist.id,
                option: "showTrackAvailability",
                enabled: playlist.showTrackAvailability !== true,
              })
            }
          >
            Show Track Availability
          </Stack.Toolbar.MenuAction>
        </Stack.Toolbar.Menu>,
      ]
    : [];

  const leave =
    !canManage && isMember ? (
      <Stack.Toolbar.MenuAction
        icon={nativeIcon("leave")}
        destructive
        onPress={confirmLeave}
      >
        Leave Playlist
      </Stack.Toolbar.MenuAction>
    ) : null;

  const sheets = showMembers ? (
    <PlaylistCollaboratorsSheet
      playlist={playlist}
      onDismiss={() => setShowMembers(false)}
    />
  ) : null;

  return { items, leave, sheets };
}

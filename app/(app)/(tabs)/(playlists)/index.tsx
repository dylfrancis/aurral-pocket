import LibraryPlaylistsScreen from "@/app/(app)/(tabs)/(library)/playlists";
import { SettingsToolbar } from "@/components/navigation/SettingsToolbar";

export { ErrorBoundary } from "@/app/(app)/(tabs)/(library)/playlists";

export default function PlaylistsTab() {
  return (
    <>
      <SettingsToolbar />
      <LibraryPlaylistsScreen />
    </>
  );
}

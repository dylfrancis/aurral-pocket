import type { ErrorBoundaryProps } from "expo-router";
import { LibraryPlaylistsScreen } from "@/components/library/LibraryPlaylistsScreen";
import { SettingsToolbar } from "@/components/navigation/SettingsToolbar";
import { RouteErrorBoundary } from "@/components/ui/RouteErrorBoundary";

export default function PlaylistsTab() {
  return (
    <>
      <SettingsToolbar />
      <LibraryPlaylistsScreen />
    </>
  );
}

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <RouteErrorBoundary {...props} message="Failed to load playlists" />;
}

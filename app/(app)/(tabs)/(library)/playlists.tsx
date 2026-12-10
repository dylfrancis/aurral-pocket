import type { ErrorBoundaryProps } from "expo-router";
import { LibraryPlaylistsScreen } from "@/components/library/LibraryPlaylistsScreen";
import { RouteErrorBoundary } from "@/components/ui/RouteErrorBoundary";

export default LibraryPlaylistsScreen;

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <RouteErrorBoundary {...props} message="Failed to load playlists" />;
}

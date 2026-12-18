import type { ErrorBoundaryProps } from "expo-router";
import { ExplorePlaylistsScreen } from "@/components/discover/ExplorePlaylistsScreen";
import { RouteErrorBoundary } from "@/components/ui/RouteErrorBoundary";

export default ExplorePlaylistsScreen;

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <RouteErrorBoundary {...props} message="Failed to load playlists" />;
}

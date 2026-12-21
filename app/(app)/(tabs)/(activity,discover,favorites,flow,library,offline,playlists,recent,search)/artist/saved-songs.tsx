import type { ErrorBoundaryProps } from "expo-router";
import { SavedArtistSongsScreen } from "@/components/artist/SavedArtistSongsScreen";
import { RouteErrorBoundary } from "@/components/ui/RouteErrorBoundary";

export default SavedArtistSongsScreen;

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <RouteErrorBoundary {...props} message="Failed to load songs" />;
}

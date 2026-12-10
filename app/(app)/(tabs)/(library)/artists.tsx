import type { ErrorBoundaryProps } from "expo-router";
import { LibraryArtistsScreen } from "@/components/library/LibraryArtistsScreen";
import { RouteErrorBoundary } from "@/components/ui/RouteErrorBoundary";

export default LibraryArtistsScreen;

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <RouteErrorBoundary {...props} message="Failed to load library" />;
}

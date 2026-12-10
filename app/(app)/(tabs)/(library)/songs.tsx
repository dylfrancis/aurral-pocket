import type { ErrorBoundaryProps } from "expo-router";
import { LibrarySongsScreen } from "@/components/library/LibrarySongsScreen";
import { RouteErrorBoundary } from "@/components/ui/RouteErrorBoundary";

export default LibrarySongsScreen;

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <RouteErrorBoundary {...props} message="Failed to load songs" />;
}

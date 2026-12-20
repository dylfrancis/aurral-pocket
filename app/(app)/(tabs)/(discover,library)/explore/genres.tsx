import type { ErrorBoundaryProps } from "expo-router";
import { ExploreGenresScreen } from "@/components/discover/ExploreGenresScreen";
import { RouteErrorBoundary } from "@/components/ui/RouteErrorBoundary";

export default ExploreGenresScreen;

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <RouteErrorBoundary {...props} message="Failed to load genres" />;
}

import type { ErrorBoundaryProps } from "expo-router";
import { NearbyShowsScreen } from "@/components/discover/NearbyShowsScreen";
import { RouteErrorBoundary } from "@/components/ui/RouteErrorBoundary";

export default NearbyShowsScreen;

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return (
    <RouteErrorBoundary {...props} message="Failed to load nearby shows" />
  );
}

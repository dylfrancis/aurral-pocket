import type { ErrorBoundaryProps } from "expo-router";
import { DiscoverScreen } from "@/components/discover/DiscoverScreen";
import { RouteErrorBoundary } from "@/components/ui/RouteErrorBoundary";

export default DiscoverScreen;

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <RouteErrorBoundary {...props} message="Failed to load Discover" />;
}

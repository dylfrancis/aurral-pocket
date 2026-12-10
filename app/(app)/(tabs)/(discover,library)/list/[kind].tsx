import type { ErrorBoundaryProps } from "expo-router";
import { DiscoverListScreen } from "@/components/discover/DiscoverListScreen";
import { RouteErrorBoundary } from "@/components/ui/RouteErrorBoundary";

export default DiscoverListScreen;

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <RouteErrorBoundary {...props} message="Failed to load list" />;
}

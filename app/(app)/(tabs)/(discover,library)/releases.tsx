import type { ErrorBoundaryProps } from "expo-router";
import { RecentReleasesScreen } from "@/components/discover/RecentReleasesScreen";
import { RouteErrorBoundary } from "@/components/ui/RouteErrorBoundary";

export default RecentReleasesScreen;

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <RouteErrorBoundary {...props} message="Failed to load releases" />;
}

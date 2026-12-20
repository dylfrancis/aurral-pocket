import type { ErrorBoundaryProps } from "expo-router";
import { ExploreCategoryScreen } from "@/components/discover/ExploreCategoryScreen";
import { RouteErrorBoundary } from "@/components/ui/RouteErrorBoundary";

export default ExploreCategoryScreen;

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <RouteErrorBoundary {...props} message="Failed to load Explore" />;
}

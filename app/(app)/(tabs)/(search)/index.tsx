import type { ErrorBoundaryProps } from "expo-router";
import { SearchScreen } from "@/components/search/SearchScreen";
import { RouteErrorBoundary } from "@/components/ui/RouteErrorBoundary";

export default SearchScreen;

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <RouteErrorBoundary {...props} message="Failed to load search" />;
}

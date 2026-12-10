import type { ErrorBoundaryProps } from "expo-router";
import { SearchResultsScreen } from "@/components/search/SearchResultsScreen";
import { RouteErrorBoundary } from "@/components/ui/RouteErrorBoundary";

export default SearchResultsScreen;

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <RouteErrorBoundary {...props} message="Failed to load results" />;
}

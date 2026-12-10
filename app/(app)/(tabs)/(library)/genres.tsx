import type { ErrorBoundaryProps } from "expo-router";
import { LibraryGenresScreen } from "@/components/library/LibraryGenresScreen";
import { RouteErrorBoundary } from "@/components/ui/RouteErrorBoundary";

export default LibraryGenresScreen;

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <RouteErrorBoundary {...props} message="Failed to load genres" />;
}

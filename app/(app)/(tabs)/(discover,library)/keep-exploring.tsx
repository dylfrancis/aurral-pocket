import type { ErrorBoundaryProps } from "expo-router";
import { KeepExploringScreen } from "@/components/discover/KeepExploringScreen";
import { RouteErrorBoundary } from "@/components/ui/RouteErrorBoundary";

export default KeepExploringScreen;

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <RouteErrorBoundary {...props} message="Failed to load artists" />;
}

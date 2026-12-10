import type { ErrorBoundaryProps } from "expo-router";
import { BlocklistScreen } from "@/components/blocklist/BlocklistScreen";
import { RouteErrorBoundary } from "@/components/ui/RouteErrorBoundary";

export default BlocklistScreen;

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <RouteErrorBoundary {...props} message="Failed to load blocklist" />;
}

import type { ErrorBoundaryProps } from "expo-router";
import { FlowsScreen } from "@/components/flow/FlowsScreen";
import { RouteErrorBoundary } from "@/components/ui/RouteErrorBoundary";

export default FlowsScreen;

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <RouteErrorBoundary {...props} message="Failed to load flows" />;
}

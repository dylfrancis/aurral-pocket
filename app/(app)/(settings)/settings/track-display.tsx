import type { ErrorBoundaryProps } from "expo-router";
import { RouteErrorBoundary } from "@/components/ui/RouteErrorBoundary";

export { TrackDisplayScreen as default } from "@/components/settings/TrackDisplayScreen";

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return (
    <RouteErrorBoundary {...props} message="Failed to load Track Display" />
  );
}

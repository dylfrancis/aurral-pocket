import type { ErrorBoundaryProps } from "expo-router";
import { FavoritesScreen } from "@/components/library/FavoritesScreen";
import { SettingsToolbar } from "@/components/navigation/SettingsToolbar";
import { RouteErrorBoundary } from "@/components/ui/RouteErrorBoundary";

export default function FavoritesTab() {
  return (
    <>
      <SettingsToolbar />
      <FavoritesScreen />
    </>
  );
}

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <RouteErrorBoundary {...props} message="Failed to load favorites" />;
}

import type { ErrorBoundaryProps } from "expo-router";
import { LibraryAlbumsScreen } from "@/components/library/LibraryAlbumsScreen";
import { SettingsToolbar } from "@/components/navigation/SettingsToolbar";
import { RouteErrorBoundary } from "@/components/ui/RouteErrorBoundary";

/** Library home's Recently Played rail in full, sorted apart from Albums. */
export default function RecentlyPlayedTab() {
  return (
    <>
      <SettingsToolbar />
      <LibraryAlbumsScreen recentlyPlayed />
    </>
  );
}

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return <RouteErrorBoundary {...props} message="Failed to load albums" />;
}

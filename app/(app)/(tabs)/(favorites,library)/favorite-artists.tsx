import { useLocalSearchParams, type ErrorBoundaryProps } from "expo-router";
import { LibraryArtistsScreen } from "@/components/library/LibraryArtistsScreen";
import { RouteErrorBoundary } from "@/components/ui/RouteErrorBoundary";

export default function FavoriteArtistsRoute() {
  const { sort } = useLocalSearchParams<{ sort?: string }>();
  return <LibraryArtistsScreen favorites openedSort={sort} />;
}

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return (
    <RouteErrorBoundary {...props} message="Failed to load favorite artists" />
  );
}

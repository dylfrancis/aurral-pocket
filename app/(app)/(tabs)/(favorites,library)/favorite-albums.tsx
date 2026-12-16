import { useLocalSearchParams, type ErrorBoundaryProps } from "expo-router";
import { LibraryAlbumsScreen } from "@/components/library/LibraryAlbumsScreen";
import { RouteErrorBoundary } from "@/components/ui/RouteErrorBoundary";

export default function FavoriteAlbumsRoute() {
  const { sort } = useLocalSearchParams<{ sort?: string }>();
  return <LibraryAlbumsScreen favorites openedSort={sort} />;
}

export function ErrorBoundary(props: ErrorBoundaryProps) {
  return (
    <RouteErrorBoundary {...props} message="Failed to load favorite albums" />
  );
}

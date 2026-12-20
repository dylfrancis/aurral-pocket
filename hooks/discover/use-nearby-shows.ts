import { useCallback, useEffect } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { saveNearbyLocation } from "@/lib/api/explore";
import { getNearbyShows } from "@/lib/api/search";
import { notifyError } from "@/lib/feedback";
import { discoverKeys } from "@/lib/query-keys";
import type { NearbyLocationChoice } from "@/lib/types/explore";

/** Where the phone kept the location before Aurral saved it for the account. */
const PHONE_LOCATION_KEYS = [
  "discoverNearbyMode",
  "discoverNearbyZip",
  "discoverNearbyCountry",
] as const;
/** Both Shows Near You screens can ask at once; they share one move. */
let movingPhoneLocation: Promise<void> | null = null;

/**
 * Gives Aurral a location picked on the phone before Aurral kept one, then
 * forgets the phone's copy, so later calls find nothing. Kept for the next
 * try if the save fails.
 */
async function movePhoneLocation(
  serverHasOne: boolean,
  queryClient: QueryClient,
) {
  const [[, mode], [, zip], [, country]] =
    await AsyncStorage.multiGet(PHONE_LOCATION_KEYS);
  let choice: NearbyLocationChoice | null = null;
  if (mode === "zip" && zip) {
    choice = { mode: "zip", zip, ...(country ? { country } : {}) };
  } else if (mode === "ip") {
    choice = { mode: "ip" };
  }
  if (choice && !serverHasOne) {
    await saveNearbyLocation(choice);
    void queryClient.invalidateQueries({
      queryKey: discoverKeys.nearbyShows(),
    });
  }
  await AsyncStorage.multiRemove(PHONE_LOCATION_KEYS);
}

/**
 * Shows near the location saved with Aurral, which the web shares; none until
 * one is saved. Your Location has Aurral place the request by its IP address.
 */
export function useNearbyShows() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: discoverKeys.nearbyShows(),
    queryFn: getNearbyShows,
    staleTime: 30 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    retry: 1,
    retryDelay: (attempt) => 1000 * 2 ** attempt,
  });
  const change = useMutation({
    mutationFn: (choice: NearbyLocationChoice) => saveNearbyLocation(choice),
    // The shows on screen are for the last location, so they go at once.
    onSuccess: () =>
      queryClient.resetQueries({ queryKey: discoverKeys.nearbyShows() }),
    onError: (error) => notifyError("Couldn't save your location", error),
  });
  const { mutate } = change;

  const loaded = query.isSuccess;
  const serverHasOne = !!query.data?.location;
  useEffect(() => {
    if (!loaded || movingPhoneLocation) return;
    movingPhoneLocation = movePhoneLocation(serverHasOne, queryClient)
      .catch(() => {})
      .finally(() => {
        movingPhoneLocation = null;
      });
  }, [loaded, serverHasOne, queryClient]);

  const location = query.data?.location ?? null;
  const zip = location?.source === "zip" ? (location.postalCode ?? "") : "";

  return {
    data: query.data,
    location,
    isLoading: query.isLoading,
    /** Why the first load failed; a failed refresh keeps the shows. */
    errorMessage: query.isLoadingError
      ? query.error.message || "Please try again."
      : null,
    refetch: query.refetch,
    /** How the saved location was chosen; null with none saved. */
    mode: location?.source ?? null,
    appliedZip: zip,
    appliedCountry: zip ? (location?.countryCode ?? "") : "",
    saving: change.isPending,
    chooseYourLocation: useCallback(() => mutate({ mode: "ip" }), [mutate]),
    saveZip: useCallback(
      (zip: string, country: string) =>
        mutate({ mode: "zip", zip, ...(country ? { country } : {}) }),
      [mutate],
    ),
    locationLabel: location?.label || location?.postalCode || "your area",
  };
}

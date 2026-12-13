import "expo-router/entry";
import { registerCar } from "@/hooks/car/car-screens";
import { followLockScreenFavorite } from "@/hooks/player/follow-lock-screen-favorite";
import { listenForSiri } from "@/hooks/siri/listen-for-siri";

// When Siri or a car wakes the app, no window opens, so the router never
// renders and no screen mounts. Only what this file starts runs, so everything
// they need starts here.
listenForSiri();
registerCar();
followLockScreenFavorite();

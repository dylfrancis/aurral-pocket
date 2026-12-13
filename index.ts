import "expo-router/entry";
import { registerCar } from "@/hooks/car/car-screens";
import { followLockScreenFavorite } from "@/hooks/player/follow-lock-screen-favorite";
import { listenForSiri } from "@/hooks/siri/listen-for-siri";

// When Siri or a car wakes the app, no window opens, so the router never
// renders and no screen mounts. Android also plays on after the app is swiped
// away. Only what this file starts runs, so all of these are answered from here.
listenForSiri();
registerCar();
followLockScreenFavorite();

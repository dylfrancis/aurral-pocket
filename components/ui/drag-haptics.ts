import * as Haptics from "expo-haptics";
import { scheduleOnRN } from "react-native-worklets";

// Worklets: react-native-reorderable-list calls them on the UI thread.

const feelPickUp = () =>
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
const feelNewPlace = () => void Haptics.selectionAsync();

export function feelDragStart() {
  "worklet";
  scheduleOnRN(feelPickUp);
}

export function feelDragIndexChange() {
  "worklet";
  scheduleOnRN(feelNewPlace);
}

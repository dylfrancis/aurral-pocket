import * as Haptics from "expo-haptics";
import { scheduleOnRN } from "react-native-worklets";

/*
 * A drag list's feel: a heavy tap as a row lifts, and a tick each time the held
 * row moves into another row's place. Both run as worklets on the UI thread,
 * where react-native-reorderable-list calls them.
 */

const feelPickUp = () =>
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
const feelNewPlace = () => void Haptics.selectionAsync();

/** For ReorderableList's onDragStart. */
export function feelDragStart() {
  "worklet";
  scheduleOnRN(feelPickUp);
}

/** For ReorderableList's onIndexChange. */
export function feelDragIndexChange() {
  "worklet";
  scheduleOnRN(feelNewPlace);
}

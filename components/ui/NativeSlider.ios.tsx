import { useRef } from "react";
import { Slider } from "@expo/ui/swift-ui";
import {
  accessibilityLabel as accessibilityLabelModifier,
  disabled as disabledModifier,
  tint,
} from "@expo/ui/swift-ui/modifiers";
import { ThemedHost } from "@/components/ui/ThemedHost";
import type { NativeSliderProps } from "./native-slider";

/**
 * SwiftUI's slider. It has no colors for the thumb or the track right of it,
 * so only `filledTrackColor` applies.
 */
export function NativeSlider({
  value,
  min,
  max,
  step,
  disabled = false,
  filledTrackColor,
  accessibilityLabel,
  testID,
  onValueChange,
  onSlidingStart,
  onSlidingComplete,
}: NativeSliderProps) {
  const editing = useRef(false);
  const latestValue = useRef(value);

  return (
    // Inside a scroll view the slider passes under the header, and a host
    // that kept the bars' safe area would hold it below them instead.
    <ThemedHost matchContents={{ vertical: true }} ignoreSafeArea="all">
      <Slider
        value={value}
        min={min}
        max={max}
        step={step}
        testID={testID}
        onValueChange={(next) => {
          latestValue.current = next;
          onValueChange?.(next);
          // A VoiceOver adjustment may arrive with no editing events around
          // it, so a change outside a drag counts as finished at once.
          if (!editing.current) onSlidingComplete?.(next);
        }}
        onEditingChanged={(isEditing) => {
          editing.current = isEditing;
          if (isEditing) {
            // A press that moves nothing ends where the thumb rests.
            latestValue.current = value;
            onSlidingStart?.();
          } else {
            onSlidingComplete?.(latestValue.current);
          }
        }}
        modifiers={[
          tint(filledTrackColor),
          disabledModifier(disabled),
          accessibilityLabelModifier(accessibilityLabel),
        ]}
      />
    </ThemedHost>
  );
}

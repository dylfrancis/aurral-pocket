import { useEffect, useRef } from "react";
import { ColorPicker } from "@expo/ui/swift-ui";
import { labelsHidden } from "@expo/ui/swift-ui/modifiers";
import { normalizeHex } from "@/lib/color";
import type { AccentWellProps } from "./AccentWell";

/** A drag reports every color on its way, and each one redraws the app. */
const SETTLE_MS = 150;

/** The color well that opens the system's color picker. */
export function AccentWell({ color, onPick }: AccentWellProps) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pending = useRef<(() => void) | null>(null);

  const settle = () => {
    clearTimeout(timer.current);
    pending.current?.();
    pending.current = null;
  };

  // Leaving the page keeps the last color rather than dropping it.
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      pending.current?.();
    },
    [],
  );

  return (
    <ColorPicker
      label="Custom Accent"
      selection={color}
      supportsOpacity={false}
      onSelectionChange={(value) => {
        const picked = normalizeHex(value);
        if (!picked) return;
        pending.current = () => onPick(picked);
        clearTimeout(timer.current);
        timer.current = setTimeout(settle, SETTLE_MS);
      }}
      modifiers={[labelsHidden()]}
    />
  );
}

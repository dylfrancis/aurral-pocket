export type NumberStepperProps = {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  /**
   * The buttons move to the next multiple of it, so 12 goes to 10 or 15 by
   * 5s. 1 by default.
   */
  step?: number;
  /** VoiceOver and TalkBack read it with the value. */
  accessibilityLabel: string;
};

/** The values − and + move to from `value`, held to the range. */
export function steppedValues({
  value,
  min,
  max,
  step = 1,
}: Pick<NumberStepperProps, "value" | "min" | "max" | "step">) {
  return {
    fewer: Math.max(min, Math.ceil(value / step) * step - step),
    more: Math.min(max, Math.floor(value / step) * step + step),
  };
}

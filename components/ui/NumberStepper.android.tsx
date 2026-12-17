import { FilledTonalIconButton, Icon, Row } from "@expo/ui/jetpack-compose";
import { semantics } from "@expo/ui/jetpack-compose/modifiers";
import { ThemedHost } from "@/components/ui/ThemedHost";
import { useColors } from "@/hooks/use-colors";
import { steppedValues, type NumberStepperProps } from "./number-stepper";
import { drawable } from "@/constants/icons";

/** Compose has no stepper, so two tonal icon buttons stand in for one. */
export function NumberStepper({
  value,
  min,
  max,
  onChange,
  accessibilityLabel,
  step: stepSize,
}: NumberStepperProps) {
  const { fewer, more } = steppedValues({ value, min, max, step: stepSize });
  const colors = useColors();
  const buttonColors = {
    // Translucent, so the buttons show on a sheet as well as on a page.
    containerColor: colors.tagFill,
    disabledContainerColor: colors.tagFill,
  };

  return (
    <ThemedHost matchContents>
      <Row horizontalArrangement={{ spacedBy: 8 }}>
        <FilledTonalIconButton
          enabled={value > min}
          onClick={() => onChange(fewer)}
          colors={buttonColors}
          modifiers={[
            semantics({ contentDescription: `${accessibilityLabel}, fewer` }),
          ]}
        >
          <Icon
            source={drawable("stepDown")}
            size={20}
            tint={value > min ? colors.text : colors.tertiary}
          />
        </FilledTonalIconButton>
        <FilledTonalIconButton
          enabled={value < max}
          onClick={() => onChange(more)}
          colors={buttonColors}
          modifiers={[
            semantics({ contentDescription: `${accessibilityLabel}, more` }),
          ]}
        >
          <Icon
            source={drawable("stepUp")}
            size={20}
            tint={value < max ? colors.text : colors.tertiary}
          />
        </FilledTonalIconButton>
      </Row>
    </ThemedHost>
  );
}

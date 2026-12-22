import { Button, HStack, Image, Menu, Section, Text } from "@expo/ui/swift-ui";
import {
  accessibilityElement,
  accessibilityLabel as accessibilityLabelModifier,
  background,
  contentShape,
  fixedSize,
  font,
  foregroundStyle,
  frame,
  menuOrder,
  monospacedDigit,
  padding,
  shapes,
} from "@expo/ui/swift-ui/modifiers";
import { SleepChoiceItems } from "@/components/player/SleepChoiceItems";
import {
  ADD_MINUTES,
  type SleepTimerChipProps,
} from "@/components/player/sleep-timer-types";
import { ThemedHost } from "@/components/ui/ThemedHost";
import { sfSymbol } from "@/constants/icons";

/** A moon and the time left, which open a menu to change the running timer. */
export function SleepTimerChip({
  label,
  accessibilityLabel,
  heading,
  onAddTime,
  choices,
  onTurnOff,
  color,
  fill,
}: SleepTimerChipProps) {
  return (
    <ThemedHost matchContents>
      <Menu
        // It opens upward, which would turn the times upside down.
        modifiers={[menuOrder("fixed")]}
        label={
          <HStack
            spacing={6}
            modifiers={[
              fixedSize(),
              padding({ leading: 10, trailing: 12 }),
              frame({ height: 34 }),
              background(fill, shapes.capsule()),
              // A full-size target around the shorter chip.
              frame({ height: 44 }),
              contentShape(shapes.rectangle()),
              accessibilityElement("ignore"),
              accessibilityLabelModifier(accessibilityLabel),
            ]}
          >
            <Image systemName={sfSymbol("sleeping")} size={14} color={color} />
            <Text
              modifiers={[
                font({ size: 14, weight: "semibold" }),
                monospacedDigit(),
                foregroundStyle(color),
              ]}
            >
              {label}
            </Text>
          </HStack>
        }
      >
        <Section title={heading}>
          {onAddTime && (
            <Button
              label={`Add ${ADD_MINUTES} Minutes`}
              systemImage={sfSymbol("add")}
              onPress={onAddTime}
            />
          )}
          <Menu
            label="Change"
            systemImage={sfSymbol("time")}
            modifiers={[menuOrder("fixed")]}
          >
            <SleepChoiceItems choices={choices} />
          </Menu>
          <Button
            label="Turn Off"
            systemImage={sfSymbol("cancel")}
            role="destructive"
            onPress={onTurnOff}
          />
        </Section>
      </Menu>
    </ThemedHost>
  );
}

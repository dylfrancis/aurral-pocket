import { Button, Divider } from "@expo/ui/swift-ui";
import { Fragment } from "react";
import type { SleepChoiceItemsProps } from "@/components/player/sleep-timer-types";

/** When a sleep timer can stop, for inside a SwiftUI Menu. */
export function SleepChoiceItems({ choices }: SleepChoiceItemsProps) {
  return choices.map((group, index) => (
    <Fragment key={group[0].key}>
      {index > 0 && <Divider />}
      {group.map((choice) => (
        <Button
          key={choice.key}
          label={choice.label}
          onPress={choice.onPress}
        />
      ))}
    </Fragment>
  ));
}

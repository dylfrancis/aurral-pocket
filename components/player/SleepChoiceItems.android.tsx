import {
  DropdownMenuItem,
  HorizontalDivider,
  Icon,
  Text,
} from "@expo/ui/jetpack-compose";
import { Fragment } from "react";
import type { SleepChoiceItemsProps } from "@/components/player/sleep-timer-types";
import { drawable } from "@/constants/icons";

/** When a sleep timer can stop, for inside a Compose DropdownMenu. */
export function SleepChoiceItems({
  choices,
  android: { title, onBack, onPick },
}: Required<SleepChoiceItemsProps>) {
  return (
    <>
      <DropdownMenuItem onClick={onBack}>
        <DropdownMenuItem.Text>
          <Text>{title}</Text>
        </DropdownMenuItem.Text>
        <DropdownMenuItem.LeadingIcon>
          <Icon source={drawable("back")} size={24} contentDescription="Back" />
        </DropdownMenuItem.LeadingIcon>
      </DropdownMenuItem>
      {choices.map((group) => (
        <Fragment key={group[0].key}>
          <HorizontalDivider />
          {group.map((choice) => (
            <DropdownMenuItem
              key={choice.key}
              onClick={() => {
                onPick();
                choice.onPress();
              }}
            >
              <DropdownMenuItem.Text>
                <Text>{choice.label}</Text>
              </DropdownMenuItem.Text>
            </DropdownMenuItem>
          ))}
        </Fragment>
      ))}
    </>
  );
}

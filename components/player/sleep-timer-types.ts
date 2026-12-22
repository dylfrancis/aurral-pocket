export type SleepChoice = { key: string; label: string; onPress: () => void };

/** When a sleep timer can stop, in groups a menu sets apart with dividers. */
export type SleepChoices = SleepChoice[][];

export type SleepChoiceItemsProps = {
  choices: SleepChoices;
  /** Android has no submenus, so the choices replace the menu's own items, under a row back to them. */
  android?: { title: string; onBack: () => void; onPick: () => void };
};

export type SleepTimerChipProps = {
  /** The time left, or what it stops after. */
  label: string;
  accessibilityLabel: string;
  /** Heads the menu: when the music stops. */
  heading: string;
  /** Left out unless the timer has a time to add to. */
  onAddTime?: () => void;
  choices: SleepChoices;
  onTurnOff: () => void;
  color: string;
  fill: string;
};

/** The minutes the running timer's menu adds. */
export const ADD_MINUTES = 5;

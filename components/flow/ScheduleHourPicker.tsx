import { MenuPicker } from "@/components/ui/MenuPicker";
import { formatHour, scheduleHour } from "@/lib/flow-format";

type Props = {
  value: string;
  onChange: (value: string) => void;
};

const toHourString = (hour: number) => `${String(hour).padStart(2, "0")}:00`;

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

export function ScheduleHourPicker({ value, onChange }: Props) {
  // Read each time, so a change to the phone's 24-hour setting shows.
  const options = HOURS.map((hour) => ({
    value: toHourString(hour),
    label: formatHour(hour),
  }));
  return (
    <MenuPicker
      accessibilityLabel="Refresh time"
      // A saved time off the hour, such as "07:30", shows as its hour.
      value={toHourString(scheduleHour(value))}
      options={options}
      onChange={onChange}
    />
  );
}

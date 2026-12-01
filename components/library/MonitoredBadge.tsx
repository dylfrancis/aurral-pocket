import { Chip } from "@/components/ui/Chip";

type MonitoredBadgeProps = {
  monitored: boolean;
};

export function MonitoredBadge({ monitored }: MonitoredBadgeProps) {
  return (
    <Chip
      label={monitored ? "Monitored" : "Unmonitored"}
      icon={monitored ? "monitored" : "unmonitored"}
      variant={monitored ? "brand" : "subtle"}
    />
  );
}

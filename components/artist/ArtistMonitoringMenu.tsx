import { Stack } from "expo-router";
import { MonitoringForm } from "@/components/artist/MonitoringForm";
import { AppSheet, useSheet } from "@/components/ui/AppSheet";
import { checkableMenuItem } from "@/components/ui/MenuOptions";
import { nativeIcon } from "@/constants/icons";
import { useHasPermission } from "@/hooks/auth/use-has-permission";
import {
  useArtistMonitoring,
  useSetArtistMonitoring,
} from "@/hooks/library/use-artist-monitoring";
import {
  describeMonitoringRules,
  monitoringChoice,
  type MonitoringChoice,
} from "@/lib/monitoring-rules";

/**
 * The Monitoring submenu for the artist page's menu, and the sheet its Custom
 * Rules opens, to mount beside the page. The menu is an element, not a
 * component, so the toolbar sees it as a direct child of its Menu.
 */
export function useArtistMonitoringMenu(
  /** Omitted for an artist Aurral can't monitor: no MBID, or not in the Library. */
  mbid: string | undefined,
  artistName: string,
) {
  const hasPermission = useHasPermission();
  const canChange = hasPermission("changeMonitoring");
  const { data: state } = useArtistMonitoring(mbid);
  const change = useSetArtistMonitoring(mbid ?? "", artistName);
  const sheet = useSheet();

  if (!mbid || !state?.added) return { menu: null, sheet: null };

  // Shows the pick at once. A refused change falls back to the server's.
  const choice = monitoringChoice(
    change.isPending && change.variables ? change.variables : state,
  );
  const customRules = state.monitored && !state.useDefault ? state.rules : null;

  const select = (next: MonitoringChoice) => {
    if (next === "custom") {
      sheet.present();
      return;
    }
    if (next === choice || change.isPending) return;
    change.mutate(
      next === "off"
        ? { monitored: false }
        : { monitored: true, useDefault: true },
    );
  };

  const options: { value: MonitoringChoice; title: string; detail: string }[] =
    [
      {
        value: "default",
        title: "Default Rules",
        detail: describeMonitoringRules(state.defaultRules),
      },
      {
        value: "custom",
        title: "Custom Rules…",
        detail: customRules
          ? describeMonitoringRules(customRules)
          : "Pick what downloads",
      },
      {
        value: "off",
        title: "Not Monitored",
        detail: "Nothing new downloads",
      },
    ];

  return {
    menu: (
      <Stack.Toolbar.Menu title="Monitoring" icon={nativeIcon("monitoring")}>
        {options.map(({ value, title, detail }) => (
          <Stack.Toolbar.MenuAction
            key={value}
            {...checkableMenuItem(value === choice)}
            // Android's menu has no subtitles.
            subtitle={detail}
            // Someone who can't change it still sees which one is on.
            disabled={!canChange}
            onPress={() => select(value)}
          >
            {title}
          </Stack.Toolbar.MenuAction>
        ))}
      </Stack.Toolbar.Menu>
    ),
    sheet: (
      <AppSheet sheet={sheet} snapPoints={["full"]}>
        <MonitoringForm
          title="Monitoring"
          artistName={artistName}
          defaultRules={state.defaultRules}
          initialChoice="custom"
          initialRules={customRules}
          offDescription="Nothing new downloads"
          submitLabel="Save"
          submitIcon="check"
          submitting={change.isPending}
          onSubmit={(monitoring) =>
            change.mutate(monitoring, { onSuccess: () => sheet.close() })
          }
        />
      </AppSheet>
    ),
  };
}

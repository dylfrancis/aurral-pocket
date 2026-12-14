import { useEffect, useState } from "react";
import { FieldGroup, Host } from "@expo/ui";
import {
  SettingsNote,
  useSettingsRow,
} from "@/components/settings/SettingsRows";
import { nativeIcon } from "@/constants/icons";
import { onForeground } from "@/lib/foreground";
import {
  LINK_SERVICES,
  serviceLinkState,
  type ServiceLinkState,
} from "@/lib/streaming-links";
import LinkSettings, { type LinkStates } from "@/modules/link-settings";

const OPEN_ICON = nativeIcon("openExternal");

const STATE_LABELS: Record<ServiceLinkState, string> = {
  on: "On",
  off: "Off",
  some: "Some Links",
};

function readLinkStates(): LinkStates | null {
  try {
    return LinkSettings?.getLinkStates() ?? null;
  } catch (error) {
    console.error(error);
    return null;
  }
}

/**
 * Android only: which services' links open Pocket, and the way to App info ›
 * Open by default, where each is turned on. Read again on coming back.
 */
export function OpenLinksScreen() {
  const row = useSettingsRow();
  const [states, setStates] = useState(readLinkStates);

  useEffect(() => onForeground(() => setStates(readLinkStates())), []);

  return (
    <Host style={{ flex: 1 }}>
      <FieldGroup>
        <FieldGroup.Section>
          {states
            ? LINK_SERVICES.map((service) =>
                row({
                  label: service.name,
                  value: STATE_LABELS[serviceLinkState(service, states)],
                }),
              )
            : null}
          <FieldGroup.SectionFooter>
            <SettingsNote>
              {states
                ? !states.allowed
                  ? "Links can't open Aurral while Open supported links is off. Turn it on in Open by Default, then tap Add link."
                  : "Tap Open by Default, then Add link, and tick each site. If a service's own app is installed, turn off its links in that app's App info first."
                : "Android asks which app to open these links with."}
            </SettingsNote>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>
        <FieldGroup.Section>
          {row({
            icon: OPEN_ICON,
            label: states ? "Open by Default" : "App Info",
            action: true,
            onPress: () => LinkSettings?.openByDefaultSettings(),
          })}
          <FieldGroup.SectionFooter>
            <SettingsNote>
              Share › Aurral opens a link from Spotify, Apple Music, YouTube
              Music, TIDAL, Deezer or song.link without this.
            </SettingsNote>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>
      </FieldGroup>
    </Host>
  );
}

import { FieldGroup, Host } from "@expo/ui";
import * as Haptics from "expo-haptics";
import { Stack, useRouter } from "expo-router";
import { useSettingsRow } from "@/components/settings/SettingsRows";
import { IS_ANDROID, IS_IOS } from "@/constants/platform";
import { useAuth } from "@/contexts/auth-context";
import { useThemePreference } from "@/contexts/theme-context";
import { useLogout } from "@/hooks/auth/use-logout";
import { useSession } from "@/hooks/auth/use-session";
import {
  useHasUserAccount,
  useSharedLinks,
} from "@/hooks/share/use-share-links";
import { useDiscoverLayout } from "@/hooks/discover/use-discover-layout";
import { useArtistPageLayout } from "@/hooks/library/use-artist-page-layout";
import { useSearchLayout } from "@/hooks/search/use-search-layout";
import { useAccounts } from "@/lib/accounts";
import { setAuthToken } from "@/lib/api/client";
import { confirmDestructive } from "@/lib/feedback";
import { useShazamHistory } from "@/lib/shazam/history";
import { isShazamAvailable } from "@/modules/shazam";
import { hostOf } from "@/lib/url";
import { APPEARANCE_LABELS } from "@/components/settings/appearance";
import { nativeIcon } from "@/constants/icons";

const ICONS = {
  account: nativeIcon("account"),
  listening: nativeIcon("headphones"),
  playback: nativeIcon("storage"),
  appearance: nativeIcon("appearance"),
  tabBar: nativeIcon("tabBar"),
  discover: nativeIcon("discover"),
  search: nativeIcon("search"),
  artistPage: nativeIcon("artist"),
  flows: nativeIcon("flow"),
  sharedLinks: nativeIcon("sharedLinks"),
  shazamHistory: nativeIcon("shazamHistory"),
  openLinks: nativeIcon("openExternal"),
  server: nativeIcon("server"),
  about: nativeIcon("info"),
  signOut: nativeIcon("leave"),
};

export function SettingsScreen() {
  const router = useRouter();
  const { user, serverUrl } = useAuth();
  const { preference } = useThemePreference();
  const logout = useLogout();
  const signedInCount = useAccounts().accounts.filter(
    (account) => account.signedIn,
  ).length;
  const row = useSettingsRow();
  const discoverLayout = useDiscoverLayout();
  const sectionsOn = discoverLayout.sections.filter((s) => s.enabled).length;
  const searchLayout = useSearchLayout();
  const searchSectionsOn = searchLayout.sections.filter(
    (s) => s.enabled,
  ).length;
  const artistPageLayout = useArtistPageLayout();
  const artistSectionsOn = artistPageLayout.sections.filter(
    (s) => s.enabled,
  ).length;
  const shazamHistory = useShazamHistory();
  // Aurral keeps links only for a user account.
  const hasAccount = useHasUserAccount();
  const sharedLinks = useSharedLinks({ enabled: hasAccount }).data?.links;
  // Reads /auth/me, which renews the stored session expiry.
  useSession();

  const signOut = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    logout.mutate(undefined);
  };

  const confirmSignOutOfAll = () =>
    confirmDestructive({
      title: "Sign Out of All Accounts?",
      message: `You’ll sign in to each of your ${signedInCount} accounts again. Their downloads stay on this phone.`,
      confirm: "Sign Out of All",
      onConfirm: () => logout.mutate({ everyAccount: true }),
    });

  return (
    <>
      {IS_IOS && (
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button
            icon="xmark"
            accessibilityLabel="Close"
            onPress={() => router.back()}
          >
            Close
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      )}
      <Host style={{ flex: 1 }}>
        <FieldGroup>
          <FieldGroup.Section>
            {row({
              icon: ICONS.account,
              label: "Account",
              value: user?.username,
              opensPage: true,
              onPress: () => router.push("/settings/account"),
            })}
            {row({
              icon: ICONS.listening,
              label: "Listening",
              opensPage: true,
              onPress: () => router.push("/settings/listening"),
            })}
            {row({
              icon: ICONS.playback,
              label: "Playback and Storage",
              opensPage: true,
              onPress: () => router.push("/settings/playback"),
            })}
            {row({
              icon: ICONS.appearance,
              label: "Appearance",
              value: APPEARANCE_LABELS[preference],
              opensPage: true,
              onPress: () => router.push("/settings/appearance"),
            })}
            {row({
              icon: ICONS.tabBar,
              label: "Tab Bar",
              opensPage: true,
              onPress: () => router.push("/settings/tab-bar"),
            })}
            {row({
              icon: ICONS.discover,
              label: "Discover",
              value: discoverLayout.hydrated
                ? `${sectionsOn} of ${discoverLayout.sections.length}`
                : null,
              opensPage: true,
              onPress: () => router.push("/settings/discover"),
            })}
            {row({
              icon: ICONS.search,
              label: "Search",
              value: searchLayout.hydrated
                ? `${searchSectionsOn} of ${searchLayout.sections.length}`
                : null,
              opensPage: true,
              onPress: () => router.push("/settings/search"),
            })}
            {row({
              icon: ICONS.artistPage,
              label: "Artist Page",
              value: artistPageLayout.hydrated
                ? `${artistSectionsOn} of ${artistPageLayout.sections.length}`
                : null,
              opensPage: true,
              onPress: () => router.push("/settings/artist-page"),
            })}
            {/* Aurral lets only admins read or change the download worker. */}
            {user?.role === "admin"
              ? row({
                  icon: ICONS.flows,
                  label: "Flows",
                  opensPage: true,
                  onPress: () => router.push("/settings/flows"),
                })
              : null}
          </FieldGroup.Section>
          {hasAccount || isShazamAvailable || IS_ANDROID ? (
            <FieldGroup.Section>
              {hasAccount
                ? row({
                    icon: ICONS.sharedLinks,
                    label: "Shared Links",
                    value: sharedLinks?.length
                      ? String(sharedLinks.length)
                      : null,
                    opensPage: true,
                    onPress: () => router.push("/settings/shared-links"),
                  })
                : null}
              {isShazamAvailable
                ? row({
                    icon: ICONS.shazamHistory,
                    label: "Shazam History",
                    value:
                      shazamHistory.entries.length > 0
                        ? String(shazamHistory.entries.length)
                        : null,
                    opensPage: true,
                    onPress: () => router.push("/settings/shazam-history"),
                  })
                : null}
              {/* iPhone opens another company's links only in its own app,
                  so there's nothing to turn on there. */}
              {IS_ANDROID
                ? row({
                    icon: ICONS.openLinks,
                    label: "Open Links",
                    opensPage: true,
                    onPress: () => router.push("/settings/open-links"),
                  })
                : null}
            </FieldGroup.Section>
          ) : null}
          <FieldGroup.Section>
            {row({
              icon: ICONS.server,
              label: "Server",
              value: serverUrl ? hostOf(serverUrl) : null,
              opensPage: true,
              onPress: () => router.push("/settings/server"),
            })}
            {row({
              icon: ICONS.about,
              label: "About",
              opensPage: true,
              onPress: () => router.push("/settings/about"),
            })}
          </FieldGroup.Section>
          <FieldGroup.Section>
            {row({
              icon: ICONS.signOut,
              label: logout.isPending ? "Signing Out…" : "Sign Out",
              destructive: true,
              disabled: logout.isPending,
              onPress: () => signOut(),
            })}
            {signedInCount > 1
              ? row({
                  label: "Sign Out of All Accounts",
                  action: true,
                  disabled: logout.isPending,
                  onPress: confirmSignOutOfAll,
                })
              : null}
            {__DEV__
              ? row({
                  label: "Invalidate Session (debug)",
                  onPress: () => setAuthToken("invalid-token-for-testing"),
                })
              : null}
          </FieldGroup.Section>
        </FieldGroup>
      </Host>
    </>
  );
}

import { useState } from "react";
import { Alert } from "react-native";
import { FieldGroup, Host, Icon, TextInput } from "@expo/ui";
import * as Burnt from "burnt";
import * as Haptics from "expo-haptics";
import { confirmRemoveAccount } from "@/components/auth/confirm-remove-account";
import {
  SettingsNote,
  useFieldColors,
  useSettingsRow,
} from "@/components/settings/SettingsRows";
import { SettingsSwitch } from "@/components/settings/SettingsSwitch";
import { useAuth } from "@/contexts/auth-context";
import { nativeIcon } from "@/constants/icons";
import { useLeavesTailnet } from "@/hooks/auth/use-leaves-tailnet";
import { useLogout } from "@/hooks/auth/use-logout";
import { useRemoveAccount } from "@/hooks/auth/use-remove-account";
import { useSwitchAccount } from "@/hooks/auth/use-switch-account";
import { useChangePassword } from "@/hooks/me/use-change-password";
import { useColors } from "@/hooks/use-colors";
import { accountSubtitle, accountName, useAccounts } from "@/lib/accounts";
import { ApiError } from "@/lib/api/client";
import { copySettings, setSettingsSync } from "@/lib/settings-sync";

const ROLE_LABELS = { admin: "Admin", user: "User" } as const;
const CHECK = nativeIcon("check");

const ACCOUNTS_NOTE =
  "Each account keeps its own downloads and queue on this phone. Hold the person button on any tab to switch from there.";

const OWN_SETTINGS_NOTE =
  "Each account has its own layouts, appearance and listening settings. Copy them to your other accounts once, or sync them to keep every account the same. Cache, Wi-Fi Only, offline save quality and Google Cast are shared by every account.";

const SYNCED_SETTINGS_NOTE =
  "Changing layouts, appearance or listening settings in one account changes them in all of them.";

export function AccountScreen() {
  const row = useSettingsRow();
  const colors = useColors();
  const { user, addAccount } = useAuth();
  const switchAccount = useSwitchAccount();
  const { accounts, activeId } = useAccounts();
  const active = accounts.find((account) => account.id === activeId);
  const leavesTailnet = useLeavesTailnet();
  const removeAccount = useRemoveAccount();
  const syncSection = useSyncSection();
  const passwordSection = usePasswordSection();

  return (
    <Host style={{ flex: 1 }}>
      <FieldGroup>
        <FieldGroup.Section title="Accounts">
          {accounts.map((account) =>
            row({
              key: account.id,
              label: accountName(account),
              subtitle: accountSubtitle(account),
              trailing:
                account.id === activeId ? (
                  <Icon
                    name={CHECK}
                    size={16}
                    color={colors.brand}
                    accessibilityLabel="Selected"
                  />
                ) : null,
              onPress:
                account.id === activeId
                  ? undefined
                  : () => switchAccount(account.id),
            }),
          )}
          {row({
            label: "Add Account",
            action: true,
            onPress: () => void addAccount(),
          })}
          <FieldGroup.SectionFooter>
            <SettingsNote>{ACCOUNTS_NOTE}</SettingsNote>
          </FieldGroup.SectionFooter>
        </FieldGroup.Section>
        {syncSection}
        <FieldGroup.Section>
          {row({ label: "Username", value: user?.username })}
          {user?.role
            ? row({ label: "Role", value: ROLE_LABELS[user.role] })
            : null}
        </FieldGroup.Section>
        {passwordSection}
        {active ? (
          <FieldGroup.Section>
            {row({
              label: "Remove Account",
              destructive: true,
              disabled: removeAccount.isPending,
              onPress: () =>
                confirmRemoveAccount({
                  account: active,
                  leavesTailnet,
                  onConfirm: () => removeAccount.mutate(),
                }),
            })}
          </FieldGroup.Section>
        ) : null}
      </FieldGroup>
    </Host>
  );
}

/** Null with one account. Returns the section itself, as usePasswordSection does. */
function useSyncSection() {
  const row = useSettingsRow();
  const { accounts, syncsSettings } = useAccounts();
  // A cancelled turn-on redraws the switch, which would otherwise show on.
  const [switchKey, setSwitchKey] = useState(0);
  if (accounts.length < 2) return null;

  const changeSync = (on: boolean) => {
    if (!on) {
      setSettingsSync(false);
      return;
    }
    const cancel = () => setSwitchKey((key) => key + 1);
    Alert.alert(
      "Sync settings?",
      "Your other accounts switch to this account’s layouts, appearance and listening settings, and changes in any account reach the rest. Their Discover layout changes on the web too.",
      [
        { text: "Cancel", style: "cancel", onPress: cancel },
        { text: "Sync", onPress: () => setSettingsSync(true) },
      ],
      { onDismiss: cancel },
    );
  };

  const confirmCopy = () =>
    Alert.alert(
      "Copy settings?",
      "This account’s layouts, appearance and listening settings replace those of your other accounts, once. Their Discover layout changes on the web too.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Copy",
          onPress: () =>
            void copySettings().then(() => {
              Haptics.notificationAsync(
                Haptics.NotificationFeedbackType.Success,
              );
              Burnt.toast({ title: "Settings copied", preset: "done" });
            }),
        },
      ],
    );

  return (
    <FieldGroup.Section title="Settings">
      {row({
        label: "Sync Settings",
        trailing: (
          <SettingsSwitch
            key={switchKey}
            value={syncsSettings}
            onChange={changeSync}
          />
        ),
      })}
      {syncsSettings
        ? null
        : row({
            label: "Copy to Other Accounts",
            action: true,
            onPress: confirmCopy,
          })}
      <FieldGroup.SectionFooter>
        <SettingsNote>
          {syncsSettings ? SYNCED_SETTINGS_NOTE : OWN_SETTINGS_NOTE}
        </SettingsNote>
      </FieldGroup.SectionFooter>
    </FieldGroup.Section>
  );
}

/**
 * Returns the section element itself: Android wraps any FieldGroup child that
 * isn't a Section in a section of its own.
 */
function usePasswordSection() {
  const row = useSettingsRow();
  const fieldColors = useFieldColors();
  const changePassword = useChangePassword();
  const logout = useLogout();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");

  const mismatch =
    !!newPassword && !!confirmation && newPassword !== confirmation;
  const canSubmit =
    !!currentPassword && !!newPassword && newPassword === confirmation;
  const busy = changePassword.isPending || logout.isPending;

  const submit = () => {
    changePassword.mutate(
      { currentPassword, newPassword },
      {
        onSuccess: () => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          Burnt.toast({
            title: "Password updated",
            message: "Sign in again to continue.",
            preset: "done",
          });
          logout.mutate({ stay: true });
        },
        onError: (error) => {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
          // Android shows only the title, so it has to say what to do.
          if (error instanceof ApiError && error.isReauthRequired) {
            Burnt.toast({
              title: "Sign in again with SSO",
              message: "Then you can set a password.",
              preset: "error",
            });
            return;
          }
          Burnt.toast({
            title: "Couldn't update password",
            message:
              error instanceof Error ? error.message : "Please try again.",
            preset: "error",
          });
        },
      },
    );
  };

  const passwordField = {
    secureTextEntry: true,
    autoCapitalize: "none",
    autoCorrect: false,
    editable: !busy,
  } as const;

  return (
    <FieldGroup.Section title="Change Password">
      <TextInput
        {...fieldColors}
        {...passwordField}
        placeholder="Current password"
        accessibilityLabel="Current password"
        autoComplete="current-password"
        onChangeText={setCurrentPassword}
      />
      <TextInput
        {...fieldColors}
        {...passwordField}
        placeholder="New password"
        accessibilityLabel="New password"
        autoComplete="new-password"
        onChangeText={setNewPassword}
      />
      <TextInput
        {...fieldColors}
        {...passwordField}
        placeholder="Confirm new password"
        accessibilityLabel="Confirm new password"
        autoComplete="new-password"
        onChangeText={setConfirmation}
        onSubmitEditing={() => {
          if (canSubmit && !busy) submit();
        }}
      />
      {row({
        label: busy ? "Updating…" : "Update Password",
        action: true,
        disabled: !canSubmit || busy,
        onPress: submit,
      })}
      <FieldGroup.SectionFooter>
        <SettingsNote tone={mismatch ? "warning" : undefined}>
          {mismatch
            ? "New password and confirmation must match."
            : "You’ll sign in again after changing it."}
        </SettingsNote>
      </FieldGroup.SectionFooter>
    </FieldGroup.Section>
  );
}

import { StyleSheet, View } from "react-native";
import { Host } from "@expo/ui";
import { confirmRemoveAccount } from "@/components/auth/confirm-remove-account";
import { SettingsActionMenu } from "@/components/settings/SettingsActionMenu";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/contexts/auth-context";
import { useLeavesTailnet } from "@/hooks/auth/use-leaves-tailnet";
import { useSwitchAccount } from "@/hooks/auth/use-switch-account";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { accountSubtitle, accountName, useAccounts } from "@/lib/accounts";

/**
 * The ways off a sign-in screen. Only an account nobody has signed in to goes
 * without asking: any other can have downloads.
 */
export function AccountOptions() {
  const scheme = useColorScheme();
  const { addAccount, removeAccount } = useAuth();
  const switchAccount = useSwitchAccount();
  const { accounts, activeId } = useAccounts();
  const leavesTailnet = useLeavesTailnet();
  const active = accounts.find((account) => account.id === activeId);
  const others = accounts.filter((account) => account.id !== activeId);

  if (!active || active.isNew) {
    return (
      <View style={styles.container}>
        <Button
          title="Change Server"
          variant="inline"
          onPress={() => void removeAccount({ startOver: true })}
        />
        {others.length > 0 && (
          <Button
            title="Cancel"
            variant="inline"
            onPress={() => void removeAccount()}
          />
        )}
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {others.length > 0 ? (
        <Host matchContents colorScheme={scheme}>
          <SettingsActionMenu
            triggerLabel="Switch Account"
            accessibilityLabel="Switch Account"
            actions={[
              ...others.map((account) => ({
                key: account.id,
                label: `${accountName(account)} · ${accountSubtitle(account)}`,
                onPress: () => switchAccount(account.id),
              })),
              {
                key: "add",
                label: "Add Account",
                onPress: () => void addAccount(),
              },
            ]}
          />
        </Host>
      ) : (
        <Button
          title="Change Server"
          variant="inline"
          onPress={() => void addAccount()}
        />
      )}
      <Button
        title="Remove Account"
        variant="inline"
        onPress={() =>
          confirmRemoveAccount({
            account: active,
            leavesTailnet,
            onConfirm: () => void removeAccount(),
          })
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 24,
    alignItems: "center",
    gap: 4,
  },
});

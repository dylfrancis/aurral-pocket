import { Alert } from "react-native";
import * as Haptics from "expo-haptics";
import { accountName, type SavedAccount } from "@/lib/accounts";
import { hostOf } from "@/lib/url";

/** Asks first: the account's downloads go with it. */
export function confirmRemoveAccount({
  account,
  leavesTailnet,
  onConfirm,
}: {
  account: SavedAccount;
  leavesTailnet: boolean;
  onConfirm: () => void;
}) {
  const host = hostOf(account.serverUrl);
  const who = account.username ? `${accountName(account)} on ${host}` : host;
  Alert.alert(
    "Remove account?",
    `Aurral Pocket forgets ${who} and deletes its downloads, saved sign-in and custom headers from this phone.${
      leavesTailnet ? " It also removes this phone from your tailnet." : ""
    } Nothing on the server changes.`,
    [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove Account",
        style: "destructive",
        onPress: () => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
          onConfirm();
        },
      },
    ],
  );
}

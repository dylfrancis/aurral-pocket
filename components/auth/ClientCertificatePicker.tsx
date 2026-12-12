import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { AppIcon } from "@/components/ui/AppIcon";
import { Text } from "@/components/ui/Text";
import { Colors, Fonts } from "@/constants/theme";
import { IS_ANDROID } from "@/constants/platform";
import { useColorScheme } from "@/hooks/use-color-scheme";
import {
  pickClientCertificate,
  type ClientCertificate,
} from "@/lib/client-certificates";
import { formatDate } from "@/lib/date-time";
import { notifyError } from "@/lib/feedback";

export const PICK_CERTIFICATE_LABEL = IS_ANDROID
  ? "Choose Certificate"
  : "Import Certificate";

export const CERTIFICATE_NOTE = IS_ANDROID
  ? "For a server that asks for one (mTLS). Choose one installed under Settings › Security."
  : "For a server that asks for one (mTLS). Aurral Pocket keeps the .p12 or .pfx file in this iPhone’s keychain.";

/** When it stops being valid, or stopped, as of `now`. */
export function certificateExpiry(
  { expiresAt }: ClientCertificate,
  now: number,
): { expired: boolean; date: string } {
  return {
    expired: expiresAt < now,
    date: formatDate(new Date(expiresAt), { dateStyle: "medium" }),
  };
}

type Props = {
  value: ClientCertificate | null;
  onChange: (certificate: ClientCertificate | null) => void;
  /** Named in Android's dialog, as the server asking. */
  serverUrl: string;
  editable?: boolean;
};

export function ClientCertificatePicker({
  value,
  onChange,
  serverUrl,
  editable = true,
}: Props) {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const [picking, setPicking] = useState(false);
  const [now] = useState(Date.now);
  const expiry = value ? certificateExpiry(value, now) : null;

  const pick = async () => {
    setPicking(true);
    try {
      const certificate = await pickClientCertificate(serverUrl);
      if (certificate) onChange(certificate);
    } catch (error) {
      notifyError("Couldn't use that certificate", error);
    } finally {
      setPicking(false);
    }
  };

  return (
    <View>
      {value ? (
        <View style={styles.row}>
          <View style={styles.details}>
            <Text variant="body" numberOfLines={1}>
              {value.name}
            </Text>
            <Text
              variant="caption"
              style={expiry?.expired ? { color: colors.error } : null}
            >
              {expiry?.expired ? "Expired" : "Expires"} {expiry?.date}
            </Text>
          </View>
          <Pressable
            onPress={() => onChange(null)}
            disabled={!editable}
            hitSlop={8}
            style={({ pressed }) => pressed && styles.pressed}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${value.name}`}
          >
            <AppIcon name="removeFromList" size={22} color={colors.subtle} />
          </Pressable>
        </View>
      ) : (
        <Pressable
          onPress={() => void pick()}
          disabled={!editable || picking}
          style={({ pressed }) => [styles.add, pressed && styles.pressed]}
          accessibilityRole="button"
        >
          <AppIcon name="add" size={18} color={colors.brand} />
          <Text variant="body" style={{ color: colors.brand, ...Fonts.medium }}>
            {PICK_CERTIFICATE_LABEL}
          </Text>
        </Pressable>
      )}
      <Text variant="caption" style={styles.hint}>
        {CERTIFICATE_NOTE}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 6,
  },
  details: {
    flex: 1,
    gap: 2,
  },
  add: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    alignSelf: "flex-start",
    paddingVertical: 10,
  },
  hint: {
    marginTop: 2,
  },
  pressed: {
    opacity: 0.6,
  },
});

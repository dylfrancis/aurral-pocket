import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Text } from "@/components/ui/Text";
import { IS_ANDROID } from "@/constants/platform";
import { useColors } from "@/hooks/use-colors";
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
  const colors = useColors();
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
          <IconButton
            icon="removeFromList"
            size={22}
            color={colors.subtle}
            accessibilityLabel={`Remove ${value.name}`}
            disabled={!editable}
            onPress={() => onChange(null)}
          />
        </View>
      ) : (
        <Button
          title={PICK_CERTIFICATE_LABEL}
          icon="add"
          variant="inline"
          disabled={!editable || picking}
          onPress={() => void pick()}
          style={styles.add}
        />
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
  // The icon lines up with the fields' edge.
  add: {
    alignSelf: "flex-start",
    paddingHorizontal: 0,
  },
  hint: {
    marginTop: 2,
  },
});
